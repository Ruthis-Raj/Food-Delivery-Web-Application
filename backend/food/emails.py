"""Emails: password reset link and the bill. In development the emails are printed in the backend terminal
(EMAIL_BACKEND=console). Set the EMAIL_* environment variables to send real emails."""
import logging

from django.conf import settings
from django.core.mail import send_mail

log = logging.getLogger(__name__)


def send_reset_email(user, uid, token, role):
    link = f'{settings.FRONTEND_URL}/reset-password/{uid}/{token}?role={role}'
    if settings.EMAIL_BACKEND.endswith('console.EmailBackend'):
        # the console email wraps long lines, which breaks the link when you copy it - so print it plainly too
        print(f'\n>>> PASSWORD RESET LINK for {user.username} (copy this whole line):\n{link}\n', flush=True)
    send_mail(
        'FoodExpress - reset your password',
        f'Hi {user.username},\n\nClick this link to set a new password (valid for 1 hour):\n{link}\n\n'
        'If you did not ask for this, you can ignore this email.',
        settings.DEFAULT_FROM_EMAIL, [user.email],
    )


def bill_text(order):
    lines = [
        'FoodExpress - Tax Invoice',
        '=' * 38,
        f'Order #{order.id}   {order.created_at.astimezone().strftime("%d %b %Y, %I:%M %p")}',
        f'Restaurant : {order.restaurant.name}',
        f'Customer   : {order.customer_name} (ID {order.user_id})',
        f'Contact    : {order.phone}',
        f'Deliver to : {order.address}',
        '-' * 38,
    ]
    for i in order.items.select_related('menu_item'):
        lines.append(f'{i.menu_item.name} x {i.quantity}'.ljust(26) + f'Rs. {i.price * i.quantity:>8}')
    lines += ['-' * 38, f'Food total'.ljust(26) + f'Rs. {order.subtotal:>8}']
    if order.discount:
        lines.append(f'Coupon {order.coupon_code}'.ljust(26) + f'-Rs. {order.discount:>7}')
    fee_label = f'Delivery fee ({order.distance_km} km)' if order.distance_km is not None else 'Delivery fee'
    lines += [
        fee_label.ljust(26) + f'Rs. {order.delivery_fee:>8}',
        'CGST 9%'.ljust(26) + f'Rs. {order.cgst:>8}',
        'SGST 9%'.ljust(26) + f'Rs. {order.sgst:>8}',
        'Total GST (18%)'.ljust(26) + f'Rs. {order.gst:>8}',
        '=' * 38,
        'TOTAL'.ljust(26) + f'Rs. {order.total:>8}',
        f'Payment: {order.get_payment_method_display()} - {order.get_payment_status_display()}',
        '',
        'Thank you for ordering with FoodExpress!',
    ]
    return '\n'.join(lines)


def send_bill_email(order):
    """Never breaks the order: if the email fails, the order is still placed."""
    if not order.user.email:
        return
    try:
        send_mail(f'Your FoodExpress bill - Order #{order.id}', bill_text(order),
                  settings.DEFAULT_FROM_EMAIL, [order.user.email])
    except Exception:
        log.exception('Could not email the bill for order %s', order.id)
