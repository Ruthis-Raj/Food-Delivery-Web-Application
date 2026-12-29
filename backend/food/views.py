from datetime import timedelta

from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.db import transaction
from django.db.models import Avg, Count, Exists, F, OuterRef, Q, Sum
from django.utils import timezone
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import generics, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from . import billing
from .emails import send_reset_email
from .models import Address, Coupon, MenuItem, Order, OrderItem, Profile, Restaurant, Review, get_user_role
from .permissions import IsRestaurantOwnerOrReadOnly, IsRestaurantUser, IsRiderUser
from .serializers import (
    AddressSerializer, AdminTokenSerializer, BillPreviewSerializer, ChangePasswordSerializer,
    CouponSerializer, CustomerTokenSerializer, MenuItemSerializer, OrderSerializer,
    OrderStatusSerializer, ProfileSerializer, RegisterSerializer, ResetPasswordSerializer,
    RestaurantRegisterSerializer, RestaurantSerializer, RestaurantTokenSerializer,
    ReviewCreateSerializer, ReviewSerializer, RiderRegisterSerializer, RiderTokenSerializer,
)


class RestaurantPagination(PageNumberPagination):
    page_size = 9
    page_size_query_param = 'page_size'
    max_page_size = 100


class OrderPagination(RestaurantPagination):
    page_size = 8


# ---------- auth ----------
class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]


class RestaurantRegisterView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        s = RestaurantRegisterSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = s.save()
        rest = user.restaurants.first()
        return Response({
            'username': user.username,
            'email': user.email,
            'role': 'restaurant',
            'restaurant_id': rest.id if rest else None,
            'restaurant_name': rest.name if rest else '',
        }, status=status.HTTP_201_CREATED)


class RiderRegisterView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        s = RiderRegisterSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = s.save()
        return Response({
            'username': user.username,
            'email': user.email,
            'role': 'rider',
        }, status=status.HTTP_201_CREATED)


class CheckAvailabilityView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        username = (request.query_params.get('username') or '').strip()
        email = (request.query_params.get('email') or '').strip()
        phone = (request.query_params.get('phone') or '').strip()
        return Response({
            'username_taken': bool(username and User.objects.filter(username__iexact=username).exists()),
            'email_taken': bool(email and User.objects.filter(email__iexact=email).exists()),
            'phone_taken': bool(phone and Profile.objects.filter(phone=phone).exists()),
        })


class CustomerLoginView(TokenObtainPairView):
    serializer_class = CustomerTokenSerializer


class RestaurantLoginView(TokenObtainPairView):
    serializer_class = RestaurantTokenSerializer


class RiderLoginView(TokenObtainPairView):
    serializer_class = RiderTokenSerializer


class AdminLoginView(TokenObtainPairView):
    serializer_class = AdminTokenSerializer


class ForgotPasswordView(APIView):
    """Sends a reset link by email for customer, restaurant, rider, or admin login."""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'forgot_password'

    def post(self, request):
        who = (request.data.get('identifier') or '').strip()
        role = request.data.get('role')
        if role not in ('customer', 'restaurant', 'rider', 'admin'):
            role = 'customer'
        if not who:
            raise ValidationError('Enter your username or email.')
        candidates = (User.objects.filter(Q(username__iexact=who) | Q(email__iexact=who), is_active=True)
                      .exclude(email='').select_related('profile'))
        user = next((u for u in candidates if get_user_role(u) == role), None)
        if user:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            try:
                send_reset_email(user, uid, default_token_generator.make_token(user), role)
            except Exception:
                pass  # do not reveal anything to the caller
        return Response({'detail': 'If an account with that username or email exists and has an email address, '
                                   'a password reset link has been sent.'})


class ResetPasswordView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        s = ResetPasswordSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        try:
            user = User.objects.get(pk=urlsafe_base64_decode(s.validated_data['uid']).decode())
        except (User.DoesNotExist, ValueError, TypeError, OverflowError):
            user = None
        if user is None or not default_token_generator.check_token(user, s.validated_data['token']):
            raise ValidationError('This reset link is invalid or has expired. Please ask for a new one.')
        user.set_password(s.validated_data['password'])
        user.save()
        return Response({'detail': 'Password changed. You can log in now.'})


# ---------- profile ----------
class ProfileView(APIView):
    def get(self, request):
        return Response(ProfileSerializer.data_for(request.user))

    def patch(self, request):
        s = ProfileSerializer(data=request.data, partial=True, context={'user': request.user})
        s.is_valid(raise_exception=True)
        return Response(s.save())


class ChangePasswordView(APIView):
    def post(self, request):
        s = ChangePasswordSerializer(data=request.data, context={'user': request.user})
        s.is_valid(raise_exception=True)
        request.user.set_password(s.validated_data['new_password'])
        request.user.save()
        return Response({'detail': 'Password changed.'})


class AddressViewSet(viewsets.ModelViewSet):
    serializer_class = AddressSerializer

    def get_queryset(self):
        return Address.objects.filter(user=self.request.user).order_by('id')

    def perform_create(self, serializer):
        if self.get_queryset().count() >= 10:
            raise ValidationError('You can save up to 10 addresses. Delete one first.')
        serializer.save(user=self.request.user)


# ---------- restaurants + menu (read: logged-in users, write: owning restaurant ONLY) ----------
class RestaurantViewSet(viewsets.ModelViewSet):
    serializer_class = RestaurantSerializer
    permission_classes = [IsRestaurantOwnerOrReadOnly]
    pagination_class = RestaurantPagination

    def get_queryset(self):
        qs = (Restaurant.objects.all()
              .annotate(avg_rating_ann=Avg('reviews__rating'), review_count_ann=Count('reviews', distinct=True))
              .prefetch_related('items'))
        if self.action != 'list':
            return qs.order_by('id')

        params = self.request.query_params
        user = self.request.user
        role = get_user_role(user)
        if params.get('mine') == '1' and role == 'restaurant':
            qs = qs.filter(owner=user)
        elif not (params.get('all') and user.is_authenticated and user.is_staff):
            qs = qs.filter(is_open=True)

        search = params.get('search', '').strip()
        if search:   # restaurant name, cuisine, address OR the name of one of its dishes
            dish_hits = MenuItem.objects.filter(name__icontains=search, is_deleted=False).values('restaurant_id')
            qs = qs.filter(Q(name__icontains=search) | Q(cuisine__icontains=search)
                           | Q(address__icontains=search) | Q(id__in=dish_hits))
        if params.get('cuisine'):
            qs = qs.filter(cuisine__iexact=params['cuisine'])
        if params.get('meal') in ('BREAKFAST', 'LUNCH', 'DINNER'):
            meal_dish = MenuItem.objects.filter(
                restaurant=OuterRef('pk'), meal=params['meal'], is_deleted=False, is_available=True
            )
            qs = qs.annotate(_has_meal=Exists(meal_dish)).filter(_has_meal=True)
        if params.get('veg') == '1':   # pure-veg restaurants only
            non_veg = MenuItem.objects.filter(restaurant=OuterRef('pk'), is_veg=False, is_deleted=False)
            has_dish = MenuItem.objects.filter(restaurant=OuterRef('pk'), is_deleted=False)
            qs = qs.annotate(_nv=Exists(non_veg), _hd=Exists(has_dish)).filter(_nv=False, _hd=True)
        if params.get('open') == '1':  # depends on the clock, so it is checked in Python
            qs = qs.filter(id__in=[r.id for r in qs if r.is_open_now])
        if params.get('lat') and params.get('lng'):
            try:
                clat, clng = float(params['lat']), float(params['lng'])
                within = [
                    r.id for r in qs
                    if r.latitude is None or r.longitude is None
                    or billing.haversine_km(r.latitude, r.longitude, clat, clng) <= billing.MAX_DELIVERY_DISTANCE_KM
                ]
                qs = qs.filter(id__in=within)
            except (TypeError, ValueError):
                pass

        ordering = params.get('ordering')
        if ordering == 'rating':
            return qs.order_by(F('avg_rating_ann').desc(nulls_last=True), 'name')
        if ordering == 'delivery_fee':
            return qs.order_by('delivery_fee', 'name')
        if ordering == 'name':
            return qs.order_by('name')
        return qs.order_by('id')

    @action(detail=False, methods=['get'])
    def cuisines(self, request):
        """The cuisine names for the filter drop-down."""
        names = (Restaurant.objects.filter(is_open=True).order_by('cuisine')
                 .values_list('cuisine', flat=True).distinct())
        return Response(list(names))

    @action(detail=True, methods=['get'])
    def reviews(self, request, pk=None):
        qs = Review.objects.filter(restaurant_id=pk).select_related('user')[:20]
        return Response(ReviewSerializer(qs, many=True).data)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    def perform_destroy(self, instance):
        with transaction.atomic():
            Order.objects.filter(restaurant=instance).delete()
            instance.delete()


class MenuItemViewSet(viewsets.ModelViewSet):
    serializer_class = MenuItemSerializer
    permission_classes = [IsRestaurantOwnerOrReadOnly]

    def get_queryset(self):
        qs = MenuItem.objects.select_related('restaurant').order_by('id')
        role = get_user_role(self.request.user)
        if self.action == 'restore':
            qs = qs.filter(is_deleted=True, restaurant__owner=self.request.user)
        elif role == 'restaurant' and self.request.query_params.get('deleted') == '1':
            qs = qs.filter(is_deleted=True, restaurant__owner=self.request.user)
        else:
            qs = qs.filter(is_deleted=False)
        if self.request.query_params.get('restaurant'):
            qs = qs.filter(restaurant_id=self.request.query_params['restaurant'])
        return qs

    def perform_destroy(self, instance):
        # SOFT delete: only this dish is hidden. The restaurant and past orders are untouched.
        instance.is_deleted = True
        instance.save(update_fields=['is_deleted'])

    @action(detail=True, methods=['post'])
    def restore(self, request, pk=None):
        dish = self.get_object()
        dish.is_deleted = False
        dish.save(update_fields=['is_deleted'])
        return Response(MenuItemSerializer(dish, context={'request': request}).data)


# ---------- coupons ----------
class CouponViewSet(viewsets.ModelViewSet):
    queryset = Coupon.objects.all().order_by('-id')
    serializer_class = CouponSerializer

    def get_permissions(self):
        if self.action == 'available':
            return [permissions.IsAuthenticated()]
        return [permissions.IsAdminUser()]

    @action(detail=False, methods=['get'])
    def available(self, request):
        """Coupons a customer can use today (shown as offers at checkout)."""
        today = timezone.localdate()
        qs = Coupon.objects.filter(is_active=True).filter(Q(valid_until__isnull=True) | Q(valid_until__gte=today))
        return Response(CouponSerializer(qs, many=True).data)


# ---------- bill preview (cart / checkout) ----------
class BillPreviewView(APIView):
    def post(self, request):
        s = BillPreviewSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        restaurant = s.validated_data['restaurant']
        lines = [(i['menu_item'], i['quantity']) for i in s.validated_data['items']
                 if i['menu_item'].restaurant_id == restaurant.id]
        distance_km = billing.resolve_distance_km(
            restaurant,
            s.validated_data.get('latitude'),
            s.validated_data.get('longitude'),
            s.validated_data.get('distance_km'),
        )
        coupon_error, coupon = '', None
        try:
            coupon = billing.find_coupon(s.validated_data.get('coupon_code'))
            bill = billing.compute_bill(restaurant, lines, coupon, distance_km=distance_km)
        except ValueError as e:
            coupon_error = str(e)
            bill = billing.compute_bill(restaurant, lines, None, distance_km=distance_km)
        within_radius = (
            distance_km is None or distance_km <= billing.MAX_DELIVERY_DISTANCE_KM
        )
        radius_error = (
            '' if within_radius else
            f'{restaurant.name} delivers only within {int(billing.MAX_DELIVERY_DISTANCE_KM)} km. '
            f'Your selected location is {distance_km} km away.'
        )
        bill.update({
            'coupon_code': coupon.code if coupon and not coupon_error else '',
            'coupon_error': coupon_error,
            'min_order': restaurant.min_order,
            'meets_min_order': bill['subtotal'] >= restaurant.min_order,
            'max_distance_km': billing.MAX_DELIVERY_DISTANCE_KM,
            'within_delivery_radius': within_radius,
            'delivery_radius_error': radius_error,
            'restaurant_has_location': restaurant.latitude is not None and restaurant.longitude is not None,
            'slabs': billing.DELIVERY_SLABS,
        })
        return Response(bill)


# ---------- orders ----------
def orders_queryset():
    return (Order.objects.select_related('restaurant', 'user', 'rider', 'rider__profile', 'review')
            .prefetch_related('items__menu_item', 'history'))


def _dashboard_stats(base_orders, rest=None):
    today = timezone.localdate()
    real = base_orders.exclude(status='CANCELLED')
    today_all = base_orders.filter(created_at__date=today)
    today_real = real.filter(created_at__date=today)
    agg = today_real.aggregate(sales=Sum('total'), gst=Sum('gst'))
    all_agg = real.aggregate(sales=Sum('total'), gst=Sum('gst'))

    def top_dish(qs):
        row = (OrderItem.objects.filter(order__in=qs)
               .values('menu_item__name', 'menu_item__restaurant__name')
               .annotate(qty=Sum('quantity')).order_by('-qty').first())
        if not row:
            return None
        return {'name': row['menu_item__name'], 'restaurant': row['menu_item__restaurant__name'], 'quantity': row['qty']}

    last7 = []
    for n in range(6, -1, -1):
        day = today - timedelta(days=n)
        last7.append({'date': day.isoformat(), 'sales': real.filter(created_at__date=day)
                      .aggregate(s=Sum('total'))['s'] or 0})

    data = {
        'date': today.isoformat(),
        'orders_today': today_real.count(),
        'cancelled_today': today_all.filter(status='CANCELLED').count(),
        'sales_today': agg['sales'] or 0,
        'gst_today': agg['gst'] or 0,
        'top_dish_today': top_dish(today_real),
        'top_dish_overall': top_dish(real),
        'new_orders': base_orders.filter(status='PLACED').count(),
        'in_progress': base_orders.filter(status__in=['RIDER_ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY']).count(),
        'total_orders': real.count(),
        'total_sales': all_agg['sales'] or 0,
        'total_gst': all_agg['gst'] or 0,
        'last7': last7,
    }
    if rest is not None:
        data['restaurant'] = RestaurantSerializer(rest).data
    return data


class OrderListCreate(generics.ListCreateAPIView):
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = OrderPagination

    def get_queryset(self):
        return orders_queryset().filter(user=self.request.user).order_by('-created_at')

    def perform_create(self, serializer):
        if get_user_role(self.request.user) != 'customer':
            raise PermissionDenied('Only customer accounts can place orders.')
        serializer.save()


class OrderCancelView(APIView):
    """Customer cancels their own order - only while it is still 'placed' and unclaimed."""

    def post(self, request, pk):
        order = generics.get_object_or_404(orders_queryset().filter(user=request.user), pk=pk)
        if not order.can_cancel:
            raise ValidationError('This order is already being prepared or picked up, so it can no longer be cancelled.')
        order.set_status('CANCELLED')
        return Response(OrderSerializer(orders_queryset().get(pk=pk), context={'request': request}).data)


class OrderReviewView(APIView):
    """Rate the restaurant after the order is delivered (one review per order)."""

    def post(self, request, pk):
        order = generics.get_object_or_404(orders_queryset().filter(user=request.user), pk=pk)
        if order.status != 'DELIVERED':
            raise ValidationError('You can review an order after it is delivered.')
        if hasattr(order, 'review'):
            raise ValidationError('You have already reviewed this order.')
        s = ReviewCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        Review.objects.create(order=order, user=request.user, restaurant=order.restaurant,
                              rating=s.validated_data['rating'], comment=s.validated_data.get('comment', ''))
        return Response(OrderSerializer(orders_queryset().get(pk=pk), context={'request': request}).data,
                        status=status.HTTP_201_CREATED)


# ---------- restaurant partner portal ----------
class MyRestaurantView(APIView):
    permission_classes = [IsRestaurantUser]

    def get(self, request):
        rest = (Restaurant.objects.filter(owner=request.user)
                .annotate(avg_rating_ann=Avg('reviews__rating'), review_count_ann=Count('reviews', distinct=True))
                .prefetch_related('items').first())
        if not rest:
            raise ValidationError('No restaurant is linked to this account.')
        return Response(RestaurantSerializer(rest, context={'request': request}).data)


class RestaurantDashboardView(APIView):
    permission_classes = [IsRestaurantUser]

    def get(self, request):
        rest = (Restaurant.objects.filter(owner=request.user)
                .annotate(avg_rating_ann=Avg('reviews__rating'), review_count_ann=Count('reviews', distinct=True))
                .prefetch_related('items').first())
        if not rest:
            raise ValidationError('No restaurant is linked to this account.')
        return Response(_dashboard_stats(Order.objects.filter(restaurant=rest), rest=rest))


class RestaurantOrderList(generics.ListAPIView):
    serializer_class = OrderSerializer
    permission_classes = [IsRestaurantUser]
    pagination_class = OrderPagination

    def get_queryset(self):
        qs = orders_queryset().filter(restaurant__owner=self.request.user).order_by('-created_at')
        if self.request.query_params.get('status'):
            qs = qs.filter(status=self.request.query_params['status'])
        return qs


class RestaurantOrderStatus(generics.UpdateAPIView):
    serializer_class = OrderStatusSerializer
    permission_classes = [IsRestaurantUser]
    http_method_names = ['patch']

    def get_queryset(self):
        return Order.objects.filter(restaurant__owner=self.request.user)

    def update(self, request, *args, **kwargs):
        order = self.get_object()
        s = self.get_serializer(order, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        new_status = s.validated_data['status']
        if order.status == 'CANCELLED':
            raise ValidationError('This order was cancelled and cannot be changed.')
        if new_status != order.status and not order.hotel_update(new_status):
            raise ValidationError('Follow the order: rider accepts, then Preparing, then Out for delivery. '
                                  'The rider marks it Delivered.')
        return Response(OrderSerializer(orders_queryset().get(pk=order.pk), context={'request': request}).data)


# ---------- rider partner portal ----------
class RiderDashboardView(APIView):
    permission_classes = [IsRiderUser]

    def get(self, request):
        profile = request.user.profile
        today = timezone.localdate()
        mine = Order.objects.filter(rider=request.user)
        delivered = mine.filter(status='DELIVERED')
        delivered_today = delivered.filter(created_at__date=today)
        return Response({
            'is_rider_online': profile.is_rider_online,
            'vehicle_type': profile.vehicle_type,
            'vehicle_number': profile.vehicle_number,
            'active_count': mine.filter(status__in=['RIDER_ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY']).count(),
            'available_count': Order.objects.filter(rider__isnull=True, status__in=['PLACED', 'PREPARING', 'OUT_FOR_DELIVERY']).count(),
            'delivered_today': delivered_today.count(),
            'total_delivered': delivered.count(),
            'earnings_today': delivered_today.aggregate(s=Sum('delivery_fee'))['s'] or 0,
            'total_earnings': delivered.aggregate(s=Sum('delivery_fee'))['s'] or 0,
        })


class RiderAvailabilityView(APIView):
    permission_classes = [IsRiderUser]

    def patch(self, request):
        profile = request.user.profile
        if 'is_rider_online' in request.data:
            profile.is_rider_online = bool(request.data['is_rider_online'])
        else:
            profile.is_rider_online = not profile.is_rider_online
        profile.save(update_fields=['is_rider_online'])
        return Response({'is_rider_online': profile.is_rider_online})


class RiderAvailableOrdersView(generics.ListAPIView):
    serializer_class = OrderSerializer
    permission_classes = [IsRiderUser]
    pagination_class = OrderPagination

    def get_queryset(self):
        return (orders_queryset()
                .filter(rider__isnull=True, status__in=['PLACED', 'PREPARING', 'OUT_FOR_DELIVERY'])
                .order_by('-created_at'))


class RiderMyOrdersView(generics.ListAPIView):
    serializer_class = OrderSerializer
    permission_classes = [IsRiderUser]
    pagination_class = OrderPagination

    def get_queryset(self):
        qs = orders_queryset().filter(rider=self.request.user).order_by('-created_at')
        state = self.request.query_params.get('state')
        if state == 'active':
            qs = qs.filter(status__in=['RIDER_ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'])
        elif state == 'completed':
            qs = qs.filter(status='DELIVERED')
        return qs


class RiderAcceptOrderView(APIView):
    permission_classes = [IsRiderUser]

    def post(self, request, pk):
        if not request.user.profile.is_rider_online:
            raise ValidationError('Switch your status to Online before accepting deliveries.')
        with transaction.atomic():
            order = generics.get_object_or_404(Order.objects.select_for_update(), pk=pk)
            if order.rider_id is not None:
                raise ValidationError('Another rider already accepted this delivery.')
            if order.status not in ('PLACED', 'PREPARING', 'OUT_FOR_DELIVERY'):
                raise ValidationError('This order is not available for pickup.')
            order.rider = request.user
            order.save(update_fields=['rider'])
            if order.status == 'PLACED':
                order.set_status('RIDER_ACCEPTED')
        return Response(OrderSerializer(orders_queryset().get(pk=pk), context={'request': request}).data)


class RiderOrderStatusView(APIView):
    permission_classes = [IsRiderUser]

    def patch(self, request, pk):
        order = generics.get_object_or_404(Order.objects.filter(rider=request.user), pk=pk)
        new_status = request.data.get('status')
        if new_status != 'DELIVERED':
            raise ValidationError('Riders can only mark an order as Delivered.')
        if order.status not in ('OUT_FOR_DELIVERY', 'DELIVERED'):
            raise ValidationError('The hotel has not sent this order out for delivery yet.')
        if new_status != order.status:
            order.set_status(new_status)
        return Response(OrderSerializer(orders_queryset().get(pk=order.pk), context={'request': request}).data)


# ---------- platform admin (read-only oversight + coupons) ----------
class AdminOrderList(generics.ListAPIView):
    """Admin sees every customer's orders (?status=PLACED to filter)."""
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAdminUser]
    pagination_class = OrderPagination

    def get_queryset(self):
        qs = orders_queryset().order_by('-created_at')
        if self.request.query_params.get('status'):
            qs = qs.filter(status=self.request.query_params['status'])
        return qs


class AdminOrderStatus(generics.UpdateAPIView):
    queryset = Order.objects.all()
    serializer_class = OrderStatusSerializer
    permission_classes = [permissions.IsAdminUser]
    http_method_names = ['patch']

    def update(self, request, *args, **kwargs):
        order = self.get_object()
        s = self.get_serializer(order, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        new_status = s.validated_data['status']
        if order.status == 'CANCELLED':
            raise ValidationError('This order was cancelled and cannot be changed.')
        if new_status != order.status and not order.hotel_update(new_status):
            raise ValidationError('Follow the order: rider accepts, then Preparing, then Out for delivery. '
                                  'The rider marks it Delivered.')
        return Response(OrderSerializer(orders_queryset().get(pk=order.pk), context={'request': request}).data)


class AdminDashboardView(APIView):
    permission_classes = [permissions.IsAdminUser]

    def get(self, request):
        return Response(_dashboard_stats(Order.objects.all()))
