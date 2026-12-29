import datetime
from decimal import Decimal

from django.core.validators import MinValueValidator, MaxValueValidator
from django.db import models
from django.contrib.auth.models import User
from django.utils import timezone

MEAL_CHOICES = [
    ('ALL', 'All day'),
    ('BREAKFAST', 'Breakfast'),
    ('LUNCH', 'Lunch'),
    ('DINNER', 'Dinner'),
]


def in_window(start, end, now):
    """True if `now` is between start and end (also works for hours that cross midnight)."""
    if start <= end:
        return start <= now <= end
    return now >= start or now <= end


def get_user_role(user):
    """Return 'admin', 'restaurant', 'rider', or 'customer' for an authenticated user."""
    if not user or not user.is_authenticated:
        return None
    if user.is_staff:
        return 'admin'
    profile = getattr(user, 'profile', None)
    if profile is None:
        profile, _ = Profile.objects.get_or_create(user=user)
    return profile.role


class Restaurant(models.Model):
    owner = models.ForeignKey(User, related_name='restaurants', null=True, blank=True, on_delete=models.CASCADE)
    name = models.CharField(max_length=100)
    cuisine = models.CharField(max_length=50)
    address = models.CharField(max_length=200)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    fssai_license = models.CharField(max_length=20, blank=True)
    image = models.ImageField(upload_to='restaurants/', blank=True, null=True)
    opening_time = models.TimeField(default=datetime.time(9, 0))
    closing_time = models.TimeField(default=datetime.time(22, 0))
    # master switch: restaurant owner can stop orders completely, even inside opening hours
    is_open = models.BooleanField(default=True)

    # bill settings
    delivery_fee = models.DecimalField(max_digits=6, decimal_places=2, default=Decimal('20.00'))
    min_order = models.DecimalField(max_digits=7, decimal_places=2, default=Decimal('100.00'))

    # meal timings set by the admin (a dish marked Breakfast can be ordered only in this window)
    breakfast_start = models.TimeField(default=datetime.time(7, 0))
    breakfast_end = models.TimeField(default=datetime.time(11, 0))
    lunch_start = models.TimeField(default=datetime.time(12, 0))
    lunch_end = models.TimeField(default=datetime.time(16, 0))
    dinner_start = models.TimeField(default=datetime.time(19, 0))
    dinner_end = models.TimeField(default=datetime.time(23, 0))

    def __str__(self):
        return self.name

    @property
    def is_open_now(self):
        """True only if the admin switch is ON and the current time is inside the opening hours."""
        if not self.is_open:
            return False
        return in_window(self.opening_time, self.closing_time, timezone.localtime().time())

    def meal_window(self, meal):
        """(start, end) of a meal, or None for 'ALL' (all day)."""
        return {
            'BREAKFAST': (self.breakfast_start, self.breakfast_end),
            'LUNCH': (self.lunch_start, self.lunch_end),
            'DINNER': (self.dinner_start, self.dinner_end),
        }.get(meal)

    def meal_is_serving(self, meal):
        window = self.meal_window(meal)
        if window is None:
            return True
        return in_window(window[0], window[1], timezone.localtime().time())


class MenuItem(models.Model):
    restaurant = models.ForeignKey(Restaurant, related_name='items', on_delete=models.CASCADE)
    category = models.CharField(max_length=50, default='Main Course')  # the "menu card" section
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    price = models.DecimalField(max_digits=7, decimal_places=2)
    is_veg = models.BooleanField(default=True)
    image = models.ImageField(upload_to='dishes/', blank=True, null=True)
    is_available = models.BooleanField(default=True)
    meal = models.CharField(max_length=10, choices=MEAL_CHOICES, default='ALL')
    # soft delete: a "deleted" dish is only hidden, so past orders keep working and the admin can restore it
    is_deleted = models.BooleanField(default=False)

    def __str__(self):
        return self.name

    @property
    def available_now(self):
        return self.is_available and not self.is_deleted and self.restaurant.meal_is_serving(self.meal)


class Coupon(models.Model):
    TYPE_CHOICES = [('PERCENT', 'Percent off'), ('FLAT', 'Flat amount off')]
    code = models.CharField(max_length=20, unique=True)
    description = models.CharField(max_length=120, blank=True)
    discount_type = models.CharField(max_length=7, choices=TYPE_CHOICES, default='PERCENT')
    value = models.DecimalField(max_digits=7, decimal_places=2)               # 10 = 10% or Rs. 10
    max_discount = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)  # cap for percent coupons
    min_order = models.DecimalField(max_digits=7, decimal_places=2, default=Decimal('0'))
    valid_until = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    def save(self, *args, **kwargs):
        self.code = self.code.strip().upper()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.code

    def discount_for(self, subtotal):
        """Discount amount for this food subtotal. Raises ValueError with a readable message if it cannot be used."""
        if not self.is_active:
            raise ValueError('This coupon is not active.')
        if self.valid_until and self.valid_until < timezone.localdate():
            raise ValueError('This coupon has expired.')
        if subtotal < self.min_order:
            raise ValueError(f'Coupon {self.code} needs a minimum order of Rs. {self.min_order}.')
        if self.discount_type == 'PERCENT':
            discount = subtotal * self.value / Decimal('100')
            if self.max_discount:
                discount = min(discount, self.max_discount)
        else:
            discount = self.value
        return min(discount, subtotal).quantize(Decimal('0.01'))


class Profile(models.Model):
    ROLE_CHOICES = [
        ('customer', 'Customer'),
        ('restaurant', 'Restaurant'),
        ('rider', 'Rider'),
    ]
    user = models.OneToOneField(User, related_name='profile', on_delete=models.CASCADE)
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='customer')
    phone = models.CharField(max_length=15, blank=True)
    # rider onboarding fields
    vehicle_type = models.CharField(max_length=30, blank=True)
    vehicle_number = models.CharField(max_length=20, blank=True)
    emergency_contact = models.CharField(max_length=15, blank=True)
    is_rider_online = models.BooleanField(default=True)

    def __str__(self):
        return f'{self.user.username} ({self.role})'


class Address(models.Model):
    user = models.ForeignKey(User, related_name='addresses', on_delete=models.CASCADE)
    label = models.CharField(max_length=30, default='Home')   # Home / Work / Other
    address = models.CharField(max_length=250)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    phone = models.CharField(max_length=15, blank=True)

    def __str__(self):
        return f'{self.label}: {self.address[:40]}'


class Order(models.Model):
    STATUS_CHOICES = [
        ('PLACED', 'Placed'),
        ('RIDER_ACCEPTED', 'Accepted by rider'),
        ('PREPARING', 'Preparing'),
        ('OUT_FOR_DELIVERY', 'Out for delivery'),
        ('DELIVERED', 'Delivered'),
        ('CANCELLED', 'Cancelled'),
    ]
    PAYMENT_CHOICES = [
        ('COD', 'Cash on Delivery'),
        ('GPAY', 'Google Pay (UPI)'),
        ('PHONEPE', 'PhonePe (UPI)'),
        ('PAYTM', 'Paytm (UPI)'),
        ('UPI', 'Other UPI app'),
        ('CARD', 'Credit / Debit card'),
        ('NETBANKING', 'Net Banking'),
        ('WALLET', 'Wallet'),
    ]
    PAYMENT_STATUS_CHOICES = [('PENDING', 'Pay on delivery'), ('PAID', 'Paid'), ('REFUNDED', 'Refunded')]
    user = models.ForeignKey(User, related_name='orders', on_delete=models.CASCADE)
    # deleting a restaurant deletes everything of it, including its past orders
    restaurant = models.ForeignKey(Restaurant, on_delete=models.CASCADE)
    rider = models.ForeignKey(User, related_name='deliveries', null=True, blank=True, on_delete=models.SET_NULL)
    customer_name = models.CharField(max_length=150, blank=True)  # saved on the bill at order time
    address = models.CharField(max_length=250)
    latitude = models.FloatField(null=True, blank=True)   # picked on the map
    longitude = models.FloatField(null=True, blank=True)
    distance_km = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    phone = models.CharField(max_length=15)

    # bill
    subtotal = models.DecimalField(max_digits=9, decimal_places=2, default=0)
    coupon_code = models.CharField(max_length=20, blank=True)
    discount = models.DecimalField(max_digits=9, decimal_places=2, default=0)
    delivery_fee = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    cgst = models.DecimalField(max_digits=9, decimal_places=2, default=0)   # 9%
    sgst = models.DecimalField(max_digits=9, decimal_places=2, default=0)   # 9%
    gst = models.DecimalField(max_digits=9, decimal_places=2, default=0)    # cgst + sgst = 18%
    total = models.DecimalField(max_digits=9, decimal_places=2, default=0)

    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PLACED')
    payment_method = models.CharField(max_length=10, choices=PAYMENT_CHOICES, default='COD')
    payment_status = models.CharField(max_length=10, choices=PAYMENT_STATUS_CHOICES, default='PENDING')
    upi_id = models.CharField(max_length=60, blank=True)  # customer's UPI id (UPI methods only)
    payment_detail = models.CharField(max_length=80, blank=True)  # e.g. "Visa ending 4242", "HDFC Bank", "Amazon Pay"
    payment_ref = models.CharField(max_length=40, blank=True)     # transaction id from the payment gateway
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'Order {self.id} by {self.user.username}'

    # the only moves allowed for the hotel: current status -> next status
    HOTEL_STEPS = {'RIDER_ACCEPTED': 'PREPARING', 'PREPARING': 'OUT_FOR_DELIVERY'}

    def hotel_update(self, status):
        """Used by the restaurant and admin screens. Returns False if this move is not allowed."""
        cancelling = status == 'CANCELLED' and self.status in ('PLACED', 'RIDER_ACCEPTED', 'PREPARING')
        if not cancelling and self.HOTEL_STEPS.get(self.status) != status:
            return False
        self.set_status(status)
        return True

    @property
    def can_cancel(self):
        return self.status == 'PLACED' and self.rider_id is None

    def set_status(self, status):
        """Single place that changes an order's status: keeps the payment status right and writes the timeline."""
        self.status = status
        if status == 'CANCELLED' and self.payment_status == 'PAID':
            self.payment_status = 'REFUNDED'        # demo: the money goes back to the customer
        if status == 'DELIVERED' and self.payment_method == 'COD':
            self.payment_status = 'PAID'            # cash is collected when the food is delivered
        self.save(update_fields=['status', 'payment_status'])
        OrderStatusLog.objects.create(order=self, status=status)


class OrderStatusLog(models.Model):
    """One row each time an order changes status - this is the timeline the customer sees."""
    order = models.ForeignKey(Order, related_name='history', on_delete=models.CASCADE)
    status = models.CharField(max_length=20, choices=Order.STATUS_CHOICES)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']


class OrderItem(models.Model):
    order = models.ForeignKey(Order, related_name='items', on_delete=models.CASCADE)
    menu_item = models.ForeignKey(MenuItem, on_delete=models.PROTECT)
    quantity = models.PositiveIntegerField(default=1)
    price = models.DecimalField(max_digits=7, decimal_places=2)


class Review(models.Model):
    order = models.OneToOneField(Order, related_name='review', on_delete=models.CASCADE)
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    restaurant = models.ForeignKey(Restaurant, related_name='reviews', on_delete=models.CASCADE)
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    comment = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
