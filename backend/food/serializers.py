from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Avg
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from . import billing, payments
from .emails import send_bill_email
from .models import (Address, Coupon, MenuItem, Order, OrderItem, OrderStatusLog, Profile,
                     Restaurant, Review, get_user_role)


def nice_time(t):
    """07:00:00 -> 7:00 AM"""
    return t.strftime('%I:%M %p').lstrip('0')


# ---------- login (separate for customer, restaurant, rider, and admin) ----------
WRONG_LOGIN = 'you have entered wrong password please enter the correct password'


class CustomerTokenSerializer(TokenObtainPairSerializer):
    """Customer login: restaurant, rider, and admin accounts are NOT allowed here."""
    default_error_messages = {'no_active_account': WRONG_LOGIN}

    def validate(self, attrs):
        data = super().validate(attrs)
        role = get_user_role(self.user)
        if role == 'admin':
            raise serializers.ValidationError('Admin accounts must use the Admin Login page.')
        if role == 'restaurant':
            raise serializers.ValidationError('Restaurant accounts must use the Restaurant Login page.')
        if role == 'rider':
            raise serializers.ValidationError('Rider accounts must use the Rider Login page.')
        data['role'] = 'customer'
        data['username'] = self.user.username
        data['has_email'] = bool(self.user.email)
        return data


class RestaurantTokenSerializer(TokenObtainPairSerializer):
    """Restaurant partner login: only restaurant accounts are allowed here."""
    default_error_messages = {'no_active_account': WRONG_LOGIN}

    def validate(self, attrs):
        data = super().validate(attrs)
        if get_user_role(self.user) != 'restaurant':
            raise serializers.ValidationError('This account is not a Restaurant Partner. Please use the correct login page.')
        rest = self.user.restaurants.first()
        data['role'] = 'restaurant'
        data['username'] = self.user.username
        data['has_email'] = bool(self.user.email)
        data['restaurant_id'] = rest.id if rest else None
        data['restaurant_name'] = rest.name if rest else ''
        return data


class RiderTokenSerializer(TokenObtainPairSerializer):
    """Rider partner login: only rider accounts are allowed here."""
    default_error_messages = {'no_active_account': WRONG_LOGIN}

    def validate(self, attrs):
        data = super().validate(attrs)
        if get_user_role(self.user) != 'rider':
            raise serializers.ValidationError('This account is not a Rider Partner. Please use the correct login page.')
        data['role'] = 'rider'
        data['username'] = self.user.username
        data['has_email'] = bool(self.user.email)
        data['is_rider_online'] = self.user.profile.is_rider_online
        return data


class AdminTokenSerializer(TokenObtainPairSerializer):
    """Admin login: only staff accounts are allowed here."""
    default_error_messages = {'no_active_account': WRONG_LOGIN}

    def validate(self, attrs):
        data = super().validate(attrs)
        if not self.user.is_staff:
            raise serializers.ValidationError('This account is not an admin.')
        data['role'] = 'admin'
        data['username'] = self.user.username
        data['has_email'] = bool(self.user.email)
        return data


def _check_unique_email(value):
    if User.objects.filter(email__iexact=value).exists():
        raise serializers.ValidationError('An account with this email already exists.')
    return value


def _check_unique_phone(value):
    phone = (value or '').strip()
    if phone and Profile.objects.filter(phone=phone).exists():
        raise serializers.ValidationError('This phone number is already registered.')
    return phone


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)
    # the email is needed for "Forgot password" and for the emailed bill
    email = serializers.EmailField(required=True)
    phone = serializers.RegexField(r'^[0-9+\-\s]{0,15}$', required=False, allow_blank=True, write_only=True,
                                   error_messages={'invalid': 'Enter a valid phone number.'})

    class Meta:
        model = User
        fields = ['username', 'first_name', 'email', 'phone', 'password']

    def validate_email(self, value):
        return _check_unique_email(value)

    def validate_phone(self, value):
        return _check_unique_phone(value)

    def create(self, validated_data):
        phone = validated_data.pop('phone', '')
        with transaction.atomic():
            user = User.objects.create_user(**validated_data)
            Profile.objects.create(user=user, role='customer', phone=phone)
        return user


class RestaurantRegisterSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    first_name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    phone = serializers.RegexField(r'^[0-9+\-\s]{7,15}$',
                                   error_messages={'invalid': 'Enter a valid phone number.'})
    password = serializers.CharField(write_only=True, min_length=6)
    restaurant_name = serializers.CharField(max_length=100)
    cuisine = serializers.CharField(max_length=50, required=False, default='South Indian')
    kitchen_address = serializers.CharField(max_length=200)
    latitude = serializers.FloatField(required=False, allow_null=True)
    longitude = serializers.FloatField(required=False, allow_null=True)
    fssai_license = serializers.RegexField(r'^(\d{14})?$', required=False, allow_blank=True,
                                           error_messages={'invalid': 'FSSAI license must be 14 digits.'})

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError('This username is already taken.')
        return value

    def validate_email(self, value):
        return _check_unique_email(value)

    def validate_phone(self, value):
        return _check_unique_phone(value)

    def create(self, validated_data):
        with transaction.atomic():
            user = User.objects.create_user(
                username=validated_data['username'],
                first_name=validated_data['first_name'],
                email=validated_data['email'],
                password=validated_data['password'],
            )
            Profile.objects.create(user=user, role='restaurant', phone=validated_data['phone'])
            Restaurant.objects.create(
                owner=user,
                name=validated_data['restaurant_name'],
                cuisine=(validated_data.get('cuisine') or 'Multi-Cuisine').strip(),
                address=validated_data['kitchen_address'],
                latitude=validated_data.get('latitude'),
                longitude=validated_data.get('longitude'),
                fssai_license=validated_data.get('fssai_license', ''),
            )
        return user


class RiderRegisterSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    first_name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    phone = serializers.RegexField(r'^[0-9+\-\s]{7,15}$',
                                   error_messages={'invalid': 'Enter a valid phone number.'})
    password = serializers.CharField(write_only=True, min_length=6)
    vehicle_type = serializers.CharField(max_length=30)
    vehicle_number = serializers.CharField(max_length=20)
    emergency_contact = serializers.RegexField(r'^[0-9+\-\s]{0,15}$', required=False, allow_blank=True,
                                               error_messages={'invalid': 'Enter a valid emergency contact phone.'})

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError('This username is already taken.')
        return value

    def validate_email(self, value):
        return _check_unique_email(value)

    def validate_phone(self, value):
        return _check_unique_phone(value)

    def create(self, validated_data):
        with transaction.atomic():
            user = User.objects.create_user(
                username=validated_data['username'],
                first_name=validated_data['first_name'],
                email=validated_data['email'],
                password=validated_data['password'],
            )
            Profile.objects.create(
                user=user,
                role='rider',
                phone=validated_data['phone'],
                vehicle_type=validated_data['vehicle_type'],
                vehicle_number=validated_data['vehicle_number'].strip().upper(),
                emergency_contact=validated_data.get('emergency_contact', ''),
                is_rider_online=True,
            )
        return user


class ResetPasswordSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    password = serializers.CharField(min_length=6)


# ---------- profile ----------
class ProfileSerializer(serializers.Serializer):
    username = serializers.CharField(read_only=True)
    role = serializers.CharField(read_only=True)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    phone = serializers.RegexField(r'^[0-9+\-\s]{0,15}$', required=False, allow_blank=True,
                                   error_messages={'invalid': 'Enter a valid phone number.'})
    vehicle_type = serializers.CharField(max_length=30, required=False, allow_blank=True)
    vehicle_number = serializers.CharField(max_length=20, required=False, allow_blank=True)
    emergency_contact = serializers.RegexField(r'^[0-9+\-\s]{0,15}$', required=False, allow_blank=True,
                                               error_messages={'invalid': 'Enter a valid emergency contact.'})
    is_rider_online = serializers.BooleanField(required=False)

    def validate_email(self, value):
        if value and User.objects.filter(email__iexact=value).exclude(pk=self.context['user'].pk).exists():
            raise serializers.ValidationError('Another account already uses this email.')
        return value

    @staticmethod
    def data_for(user):
        profile, _ = Profile.objects.get_or_create(user=user)
        return {
            'username': user.username,
            'role': get_user_role(user),
            'first_name': user.first_name,
            'last_name': user.last_name,
            'email': user.email,
            'phone': profile.phone,
            'vehicle_type': profile.vehicle_type,
            'vehicle_number': profile.vehicle_number,
            'emergency_contact': profile.emergency_contact,
            'is_rider_online': profile.is_rider_online,
        }

    def save(self):
        user = self.context['user']
        profile, _ = Profile.objects.get_or_create(user=user)
        for field in ('first_name', 'last_name', 'email'):
            if field in self.validated_data:
                setattr(user, field, self.validated_data[field])
        changed = False
        for field in ('phone', 'vehicle_type', 'vehicle_number', 'emergency_contact', 'is_rider_online'):
            if field in self.validated_data:
                val = self.validated_data[field]
                if field == 'vehicle_number' and isinstance(val, str):
                    val = val.strip().upper()
                setattr(profile, field, val)
                changed = True
        if changed:
            profile.save()
        user.save()
        return self.data_for(user)


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField()
    new_password = serializers.CharField(min_length=6)

    def validate_old_password(self, value):
        if not self.context['user'].check_password(value):
            raise serializers.ValidationError('Your current password is wrong.')
        return value


class AddressSerializer(serializers.ModelSerializer):
    class Meta:
        model = Address
        fields = ['id', 'label', 'address', 'latitude', 'longitude', 'phone']


# ---------- restaurants and menu ----------
class MenuItemSerializer(serializers.ModelSerializer):
    meal_label = serializers.CharField(source='get_meal_display', read_only=True)
    available_now = serializers.BooleanField(read_only=True)  # available + inside its meal timing
    meal_time = serializers.SerializerMethodField()
    restaurant = serializers.PrimaryKeyRelatedField(queryset=Restaurant.objects.all(), required=False)

    class Meta:
        model = MenuItem
        fields = ['id', 'restaurant', 'category', 'name', 'description', 'price', 'is_veg', 'image',
                  'is_available', 'meal', 'meal_label', 'meal_time', 'available_now', 'is_deleted']
        read_only_fields = ['is_deleted']

    def validate_restaurant(self, value):
        request = self.context.get('request')
        if request and value.owner_id != request.user.id:
            raise serializers.ValidationError('You can only post or edit dishes for your own restaurant.')
        return value

    def validate(self, attrs):
        request = self.context.get('request')
        if request and request.method == 'POST' and 'restaurant' not in attrs:
            rest = request.user.restaurants.first()
            if not rest:
                raise serializers.ValidationError('No restaurant found for your account.')
            attrs['restaurant'] = rest
        return attrs

    def get_meal_time(self, obj):
        window = obj.restaurant.meal_window(obj.meal)
        return f'{nice_time(window[0])} - {nice_time(window[1])}' if window else ''


class RestaurantSerializer(serializers.ModelSerializer):
    items = serializers.SerializerMethodField()
    is_open_now = serializers.BooleanField(read_only=True)  # switch ON + inside opening hours
    avg_rating = serializers.SerializerMethodField()
    review_count = serializers.SerializerMethodField()
    matched_dishes = serializers.SerializerMethodField()   # dishes that matched ?search=
    distance_km = serializers.SerializerMethodField()
    estimated_delivery_fee = serializers.SerializerMethodField()
    owner_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = Restaurant
        fields = ['id', 'owner_id', 'name', 'cuisine', 'address', 'latitude', 'longitude',
                  'fssai_license', 'image',
                  'opening_time', 'closing_time', 'is_open', 'is_open_now', 'delivery_fee', 'min_order',
                  'breakfast_start', 'breakfast_end', 'lunch_start', 'lunch_end',
                  'dinner_start', 'dinner_end', 'avg_rating', 'review_count', 'matched_dishes',
                  'distance_km', 'estimated_delivery_fee', 'items']

    def get_items(self, obj):
        # soft-deleted dishes are hidden for everybody here (the admin restores them from the "Hidden dishes" list)
        items = [i for i in obj.items.all() if not i.is_deleted]
        items.sort(key=lambda i: i.id)
        return MenuItemSerializer(items, many=True, context=self.context).data

    def _rating(self, obj):
        if not hasattr(obj, '_rating_cache'):
            if hasattr(obj, 'avg_rating_ann'):
                avg, count = obj.avg_rating_ann, obj.review_count_ann
            else:
                avg, count = obj.reviews.aggregate(a=Avg('rating'))['a'], obj.reviews.count()
            obj._rating_cache = (round(avg, 1) if avg else None, count or 0)
        return obj._rating_cache

    def get_avg_rating(self, obj):
        return self._rating(obj)[0]

    def get_review_count(self, obj):
        return self._rating(obj)[1]

    def get_matched_dishes(self, obj):
        request = self.context.get('request')
        term = (request.query_params.get('search', '') if request else '').strip().lower()
        if not term:
            return []
        return [i.name for i in obj.items.all() if not i.is_deleted and term in i.name.lower()][:3]

    def _distance(self, obj):
        if not hasattr(obj, '_dist_cache'):
            request = self.context.get('request')
            obj._dist_cache = None
            if request and obj.latitude is not None and obj.longitude is not None:
                try:
                    lat = float(request.query_params.get('lat'))
                    lng = float(request.query_params.get('lng'))
                    obj._dist_cache = billing.haversine_km(obj.latitude, obj.longitude, lat, lng)
                except (TypeError, ValueError):
                    pass
        return obj._dist_cache

    def get_distance_km(self, obj):
        return self._distance(obj)

    def get_estimated_delivery_fee(self, obj):
        d = self._distance(obj)
        return billing.delivery_charge_for_distance(d) if d is not None else None


class ReviewSerializer(serializers.ModelSerializer):
    customer = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = ['id', 'customer', 'rating', 'comment', 'created_at']
        read_only_fields = ['created_at']

    def get_customer(self, obj):
        return obj.user.first_name or obj.user.username


class CouponSerializer(serializers.ModelSerializer):
    class Meta:
        model = Coupon
        fields = ['id', 'code', 'description', 'discount_type', 'value', 'max_discount',
                  'min_order', 'valid_until', 'is_active']

    def validate_code(self, value):
        value = value.strip().upper()
        clash = Coupon.objects.filter(code=value)
        if self.instance:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError('This coupon code already exists.')
        return value

    def validate(self, data):
        if data.get('discount_type', getattr(self.instance, 'discount_type', 'PERCENT')) == 'PERCENT':
            if data.get('value', 0) > 100:
                raise serializers.ValidationError('A percent coupon cannot be more than 100.')
        return data


# ---------- orders ----------
class OrderItemSerializer(serializers.ModelSerializer):
    item_name = serializers.CharField(source='menu_item.name', read_only=True)

    class Meta:
        model = OrderItem
        fields = ['menu_item', 'item_name', 'quantity', 'price']
        read_only_fields = ['price']
        extra_kwargs = {'quantity': {'min_value': 1}}


class StatusLogSerializer(serializers.ModelSerializer):
    label = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = OrderStatusLog
        fields = ['status', 'label', 'created_at']


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, allow_empty=False)
    restaurant_name = serializers.CharField(source='restaurant.name', read_only=True)
    restaurant_address = serializers.CharField(source='restaurant.address', read_only=True)
    customer = serializers.CharField(source='user.username', read_only=True)
    customer_id = serializers.IntegerField(source='user_id', read_only=True)
    rider_id = serializers.IntegerField(read_only=True)
    rider_name = serializers.SerializerMethodField()
    rider_phone = serializers.SerializerMethodField()
    rider_vehicle_type = serializers.SerializerMethodField()
    rider_vehicle_number = serializers.SerializerMethodField()
    payment_method_label = serializers.CharField(source='get_payment_method_display', read_only=True)
    history = StatusLogSerializer(many=True, read_only=True)   # the status timeline
    can_cancel = serializers.BooleanField(read_only=True)
    review = serializers.SerializerMethodField()
    can_review = serializers.SerializerMethodField()
    # card / bank / wallet details used only while paying. Card number and CVV are NEVER saved.
    card_number = serializers.CharField(write_only=True, required=False, allow_blank=True)
    card_expiry = serializers.CharField(write_only=True, required=False, allow_blank=True)
    card_cvv = serializers.CharField(write_only=True, required=False, allow_blank=True)
    card_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    bank = serializers.CharField(write_only=True, required=False, allow_blank=True)
    wallet = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = Order
        fields = ['id', 'customer', 'customer_id', 'customer_name', 'restaurant', 'restaurant_name',
                  'restaurant_address', 'rider_id', 'rider_name', 'rider_phone',
                  'rider_vehicle_type', 'rider_vehicle_number',
                  'address', 'latitude', 'longitude', 'distance_km', 'phone',
                  'payment_method', 'payment_method_label', 'payment_status', 'upi_id',
                  'payment_detail', 'payment_ref',
                  'card_number', 'card_expiry', 'card_cvv', 'card_name', 'bank', 'wallet',
                  'coupon_code', 'subtotal', 'discount', 'delivery_fee', 'cgst', 'sgst', 'gst', 'total',
                  'status', 'can_cancel', 'can_review', 'review', 'history', 'created_at', 'items']
        read_only_fields = ['customer_name', 'subtotal', 'discount', 'delivery_fee', 'cgst', 'sgst', 'gst',
                            'total', 'status', 'payment_status', 'payment_detail', 'payment_ref', 'created_at']

    def get_rider_name(self, obj):
        return (obj.rider.first_name or obj.rider.username) if obj.rider else ''

    def get_rider_phone(self, obj):
        if not obj.rider:
            return ''
        prof = getattr(obj.rider, 'profile', None)
        return prof.phone if prof else ''

    def get_rider_vehicle_type(self, obj):
        if not obj.rider:
            return ''
        prof = getattr(obj.rider, 'profile', None)
        return prof.vehicle_type if prof else ''

    def get_rider_vehicle_number(self, obj):
        if not obj.rider:
            return ''
        prof = getattr(obj.rider, 'profile', None)
        return prof.vehicle_number if prof else ''

    def get_review(self, obj):
        review = getattr(obj, 'review', None)
        return {'rating': review.rating, 'comment': review.comment} if review else None

    def get_can_review(self, obj):
        return obj.status == 'DELIVERED' and not hasattr(obj, 'review')

    def validate(self, data):
        restaurant = data['restaurant']
        # the restaurant must be open right now
        if not restaurant.is_open_now:
            raise serializers.ValidationError(
                f'{restaurant.name} is closed now. Opening hours: '
                f'{nice_time(restaurant.opening_time)} - {nice_time(restaurant.closing_time)}.')

        # every dish must belong to this restaurant, be available, and be inside its meal timing
        lines = []
        for item in data['items']:
            dish = item['menu_item']
            if dish.restaurant_id != restaurant.id:
                raise serializers.ValidationError('A dish does not belong to this restaurant.')
            if dish.is_deleted or not dish.is_available:
                raise serializers.ValidationError(f'{dish.name} is not available.')
            if not restaurant.meal_is_serving(dish.meal):
                start, end = restaurant.meal_window(dish.meal)
                raise serializers.ValidationError(
                    f'{dish.name} is served only for {dish.get_meal_display()} '
                    f'({nice_time(start)} - {nice_time(end)}).')
            lines.append((dish, item['quantity']))

        # coupon + distance delivery charge + 20 km radius check + bill (GST)
        if (
            restaurant.latitude is not None and restaurant.longitude is not None
            and (data.get('latitude') is None or data.get('longitude') is None)
        ):
            raise serializers.ValidationError(
                'Please select your delivery location on the map to verify the 20 km delivery area and distance fee.'
            )
        distance_km = billing.resolve_distance_km(
            restaurant, data.get('latitude'), data.get('longitude'), data.get('distance_km'))
        billing.check_delivery_radius(restaurant, distance_km)
        try:
            coupon = billing.find_coupon(data.get('coupon_code'))
            bill = billing.compute_bill(restaurant, lines, coupon, distance_km=distance_km)
        except ValueError as e:
            raise serializers.ValidationError(str(e))
        billing.check_min_order(restaurant, bill['subtotal'])
        data['coupon_code'] = coupon.code if coupon else ''
        data['_bill'] = bill

        # check the payment details for the chosen method
        method = data.get('payment_method', 'COD')
        upi = (data.get('upi_id') or '').strip()
        data['upi_id'] = ''
        data['_detail'] = ''
        data['_card_number'] = ''
        if method in payments.UPI_APPS:
            if not payments.UPI_RE.fullmatch(upi):
                raise serializers.ValidationError('Please enter a valid UPI ID (for example name@okaxis).')
            data['upi_id'] = upi
            data['_detail'] = upi
        elif method == 'CARD':
            error, number = payments.validate_card(
                data.get('card_number'), data.get('card_expiry'), data.get('card_cvv'), data.get('card_name'))
            if error:
                raise serializers.ValidationError(error)
            data['_card_number'] = number
            data['_detail'] = f'{payments.card_brand(number)} ending {number[-4:]}'
        elif method == 'NETBANKING':
            if data.get('bank') not in payments.BANKS:
                raise serializers.ValidationError('Please choose your bank.')
            data['_detail'] = data['bank']
        elif method == 'WALLET':
            if data.get('wallet') not in payments.WALLETS:
                raise serializers.ValidationError('Please choose a wallet.')
            data['_detail'] = data['wallet']
        return data

    def create(self, validated_data):
        items_data = validated_data.pop('items')
        user = self.context['request'].user
        # these were only needed for validation / paying - never stored
        for key in ('card_number', 'card_expiry', 'card_cvv', 'card_name', 'bank', 'wallet'):
            validated_data.pop(key, None)
        detail = validated_data.pop('_detail', '')
        card_number = validated_data.pop('_card_number', '')
        bill = validated_data.pop('_bill')
        method = validated_data.get('payment_method', 'COD')

        reference = ''
        if method != 'COD':
            ok, result = payments.charge(method, bill['total'], detail, card_number)
            if not ok:
                raise serializers.ValidationError(result)
            reference = result

        validated_data.pop('distance_km', None)
        with transaction.atomic():
            order = Order.objects.create(
                user=user, customer_name=user.get_full_name() or user.username,
                payment_detail=detail, payment_ref=reference,
                payment_status='PAID' if method != 'COD' else 'PENDING',
                distance_km=bill['distance_km'],
                subtotal=bill['subtotal'], discount=bill['discount'], delivery_fee=bill['delivery_fee'],
                cgst=bill['cgst'], sgst=bill['sgst'], gst=bill['gst'], total=bill['total'],
                **validated_data)
            for item in items_data:
                OrderItem.objects.create(order=order, menu_item=item['menu_item'],
                                         quantity=item['quantity'], price=item['menu_item'].price)
            OrderStatusLog.objects.create(order=order, status='PLACED')
            # remember the phone number so the customer does not retype it next time
            profile, _ = Profile.objects.get_or_create(user=user)
            if not profile.phone:
                profile.phone = validated_data['phone']
                profile.save()
        send_bill_email(order)
        return order


class BillPreviewSerializer(serializers.Serializer):
    restaurant = serializers.PrimaryKeyRelatedField(queryset=Restaurant.objects.all())
    items = OrderItemSerializer(many=True, allow_empty=False)
    coupon_code = serializers.CharField(required=False, allow_blank=True)
    latitude = serializers.FloatField(required=False, allow_null=True)
    longitude = serializers.FloatField(required=False, allow_null=True)
    distance_km = serializers.FloatField(required=False, allow_null=True, min_value=0)


class OrderStatusSerializer(serializers.ModelSerializer):
    class Meta:
        model = Order
        fields = ['status']


class ReviewCreateSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(max_length=300, required=False, allow_blank=True)
