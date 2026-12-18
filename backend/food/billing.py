"""Bill maths in ONE place, so the cart preview, the saved order and the emailed bill always match.

GST is 18% in total, split into CGST 9% + SGST 9%.
It is charged on: food price - coupon discount + delivery fee.

Distance-based delivery charge configuration (up to 20 KM surrounding restaurant):
- 0 - 3 KM      : Rs. 20
- 3.1 - 6 KM    : Rs. 35
- 6.1 - 10 KM   : Rs. 50
- 10.1 - 12 KM  : Rs. 60
- 12.1 - 20 KM  : Rs. 70 + Rs. 5/km extra
- Above 20 KM   : Not deliverable (outside 20 km radius)
"""
import math
from decimal import Decimal, ROUND_HALF_UP

from rest_framework.exceptions import ValidationError

from .models import Coupon

HALF_RATE = Decimal('0.09')  # CGST 9% and SGST 9%
EXTRA_PER_KM_ABOVE_12 = Decimal('5.00')
MAX_DELIVERY_DISTANCE_KM = Decimal('20.00')

DELIVERY_SLABS = [
    {'range': '0 – 3 KM', 'charge': '20.00', 'label': '₹20'},
    {'range': '3.1 – 6 KM', 'charge': '35.00', 'label': '₹35'},
    {'range': '6.1 – 10 KM', 'charge': '50.00', 'label': '₹50'},
    {'range': '10.1 – 12 KM', 'charge': '60.00', 'label': '₹60'},
    {'range': '12.1 – 20 KM', 'charge': '70.00', 'label': '₹70 + ₹5/km'},
]


def money(value):
    return Decimal(value).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def haversine_km(lat1, lon1, lat2, lon2):
    """Great-circle distance between two (lat, lng) points in kilometres."""
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    km = 2 * r * math.asin(math.sqrt(a))
    return money(Decimal(str(km)))


def resolve_distance_km(restaurant, latitude=None, longitude=None, distance_km=None):
    """Authoritative distance in km from restaurant coords + customer coords, or optional distance_km."""
    if (
        restaurant.latitude is not None and restaurant.longitude is not None
        and latitude is not None and longitude is not None
    ):
        return haversine_km(restaurant.latitude, restaurant.longitude, float(latitude), float(longitude))
    if distance_km is not None:
        return money(Decimal(str(max(0.0, float(distance_km)))))
    return None


def delivery_charge_for_distance(distance_km):
    """Distance-based delivery fee slab lookup."""
    if distance_km is None:
        return Decimal('20.00')
    d = Decimal(str(distance_km))
    if d <= Decimal('3.00'):
        return Decimal('20.00')
    if d <= Decimal('6.00'):
        return Decimal('35.00')
    if d <= Decimal('10.00'):
        return Decimal('50.00')
    if d <= Decimal('12.00'):
        return Decimal('60.00')
    extra_km = d - Decimal('12.00')
    return money(Decimal('70.00') + extra_km * EXTRA_PER_KM_ABOVE_12)


def find_coupon(code):
    """Returns the Coupon for `code` (None if blank). Raises ValueError if the code does not exist."""
    code = (code or '').strip().upper()
    if not code:
        return None
    try:
        return Coupon.objects.get(code=code)
    except Coupon.DoesNotExist:
        raise ValueError(f'Coupon "{code}" is not valid.')


def compute_bill(restaurant, lines, coupon=None, distance_km=None):
    """lines = [(menu_item, quantity), ...]. Raises ValueError if the coupon cannot be used."""
    subtotal = money(sum(item.price * qty for item, qty in lines))
    discount = money(coupon.discount_for(subtotal)) if coupon else money(0)
    delivery_fee = delivery_charge_for_distance(distance_km)
    taxable = subtotal - discount + delivery_fee
    cgst = money(taxable * HALF_RATE)
    sgst = money(taxable * HALF_RATE)
    return {
        'subtotal': subtotal,
        'discount': discount,
        'distance_km': distance_km,
        'delivery_fee': delivery_fee,
        'taxable': taxable,
        'cgst': cgst,
        'sgst': sgst,
        'gst': cgst + sgst,
        'total': taxable + cgst + sgst,
    }


def check_min_order(restaurant, subtotal):
    if subtotal < restaurant.min_order:
        raise ValidationError(
            f'Minimum order for {restaurant.name} is Rs. {restaurant.min_order}. '
            f'Your food total is Rs. {subtotal}.')


def check_delivery_radius(restaurant, distance_km):
    if distance_km is not None and Decimal(str(distance_km)) > MAX_DELIVERY_DISTANCE_KM:
        raise ValidationError(
            f'{restaurant.name} delivers only within {int(MAX_DELIVERY_DISTANCE_KM)} km. '
            f'Your selected location is {distance_km} km away.'
        )
