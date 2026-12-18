"""Payment helpers: validation + a demo payment gateway.

`charge()` is the ONE place that decides whether a payment succeeded.
Right now it is a demo (no real money moves). To take real money, replace the body of
`charge()` with a call to a gateway such as Razorpay / Cashfree / PhonePe PG and return the
gateway's payment id as the reference.

Card numbers and CVV are checked here but NEVER saved - only the brand and last 4 digits are kept.
"""
import re
import secrets
from datetime import date

UPI_RE = re.compile(r'[\w.\-]{2,}@[A-Za-z][A-Za-z0-9]{1,}')

UPI_APPS = {'GPAY', 'PHONEPE', 'PAYTM', 'UPI'}

BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank',
         'Punjab National Bank', 'Bank of Baroda', 'Canara Bank', 'Indian Bank', 'Union Bank of India']

WALLETS = ['Paytm Wallet', 'Amazon Pay', 'PhonePe Wallet', 'Mobikwik', 'Freecharge']

# a card number that always fails, so you can test the "payment failed" screen
DECLINE_TEST_CARD = '4000000000000002'


def luhn_ok(number: str) -> bool:
    digits = [int(d) for d in number][::-1]
    total = sum(digits[0::2]) + sum(sum(divmod(d * 2, 10)) for d in digits[1::2])
    return total % 10 == 0


def card_brand(number: str) -> str:
    if number.startswith('4'):
        return 'Visa'
    if re.match(r'^(5[1-5]|2[2-7])', number):
        return 'Mastercard'
    if re.match(r'^(60|65|81|82|508)', number):
        return 'RuPay'
    if re.match(r'^3[47]', number):
        return 'Amex'
    return 'Card'


def validate_card(number, expiry, cvv, name):
    """Returns (error_message_or_None, cleaned_number)."""
    number = re.sub(r'[\s-]', '', number or '')
    if not number.isdigit() or not 13 <= len(number) <= 19 or not luhn_ok(number):
        return 'Please enter a valid card number.', number
    m = re.fullmatch(r'(\d{2})\s*/\s*(\d{2})', (expiry or '').strip())
    if not m:
        return 'Enter the expiry date as MM/YY.', number
    month, year = int(m.group(1)), 2000 + int(m.group(2))
    if not 1 <= month <= 12:
        return 'Enter a valid expiry month (01-12).', number
    today = date.today()
    if (year, month) < (today.year, today.month):
        return 'This card has expired.', number
    cvv_len = 4 if card_brand(number) == 'Amex' else 3
    if not re.fullmatch(rf'\d{{{cvv_len}}}', cvv or ''):
        return f'Enter the {cvv_len}-digit CVV.', number
    if not (name or '').strip():
        return 'Enter the name on the card.', number
    return None, number


def charge(method: str, amount, detail: str, card_number: str = ''):
    """Demo gateway. Returns (success, reference_or_error_message)."""
    if card_number == DECLINE_TEST_CARD:
        return False, 'Your bank declined the payment. Please try another card or payment method.'
    prefix = {'CARD': 'CRD', 'NETBANKING': 'NBK', 'WALLET': 'WLT'}.get(method, 'UPI')
    return True, f'{prefix}{secrets.token_hex(5).upper()}'
