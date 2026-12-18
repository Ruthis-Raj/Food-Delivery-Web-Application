# Food Delivery Web App

A small Swiggy/Zomato-style app with two separate sides:

**Customer** (own register + login): browses restaurants, adds dishes to a cart, picks the **delivery location on a map**
(search, click, drag the pin, or use current location - the address fills automatically), and tracks orders in **My Orders**.

**Admin** (own login page, `/admin/login`): the **only** person who can add restaurants and their menu. For each restaurant the admin sets
the **name, cuisine, address, image, opening time and closing time**; for each dish the **menu card section (category), dish name, price,
dish image, veg / non-veg** and availability. Everything the admin adds shows up on the customer pages straight away.
Admin also sees every customer order (with a map link to the delivery spot) and updates its status.
Customers cannot register as admin, and an admin account cannot log in on the customer page (and vice versa).

**Messages:** a green message appears at the top for **"Login successfully"** and **"Register successfully"**. A wrong username or password shows
**"you have entered wrong password please enter the correct password"**.

**Opening hours:** the customer sees each restaurant's opening and closing time with an *Open now / Closed now* tag. Outside those hours the
**Add** button is disabled and the server refuses the order. Times use Indian time (`Asia/Kolkata`, set in `settings.py`).

**Login first:** the app always opens on the **customer login page**. The login is kept only for the current browser session, so after closing the browser (or opening a new tab) the customer logs in again. Home, restaurants, cart, checkout and My Orders are only available after login (the API also refuses requests without a login).

**Payment at checkout (Swiggy / Zomato style):** a payment menu on the left and the details on the right, with the bill summary beside it.
- **UPI:** Google Pay, PhonePe, Paytm or any other UPI app - enter the UPI ID, tap Verify, then Pay.
- **Credit / Debit card:** live card preview, card brand detection, card number (Luhn) / expiry / CVV checks. Card number and CVV are **never saved** - only the brand and last 4 digits.
- **Net Banking:** popular bank tiles plus a list of other banks.
- **Wallets:** Paytm Wallet, Amazon Pay, PhonePe Wallet, Mobikwik, Freecharge.
- **Pay on Delivery:** shows *Pay on delivery* and becomes *Paid* when the admin marks the order Delivered.

After tapping Pay, a full-screen *processing* screen appears, then a *Payment successful* screen with the transaction ID (or *Payment failed* with Try again). Orders show the payment method, last 4 digits / bank / UPI ID and transaction ID.

> **Demo gateway:** no real money moves. All the checks and the payment result live in one function, `charge()` in `backend/food/payments.py`.
> To take real money, replace that function with a call to a gateway such as **Razorpay** (needs a merchant account and API keys).
> Test card for the *payment failed* screen: `4000 0000 0000 0002`. Test card for success: `4242 4242 4242 4242` (any future expiry, any CVV).

**Deleting a restaurant:** the admin's Delete button removes the restaurant completely, including its dishes and **all its past orders**. (Deleting a *dish* only hides it - see above.)

**Stack:** Django REST Framework + JWT (simplejwt) + React (Vite) + Leaflet / OpenStreetMap (free, no API key) + SQLite + Pillow (image upload)

## What's new in this version

**Customer**
- **Search, sort and filter** on Home: search restaurants, cuisines *and dish names* (matching dishes are shown on the card), filter by cuisine / *Open now* / *Pure veg*, sort by rating, delivery fee or name. Search inside a menu too.
- **Pagination** on the restaurant list (9 per page) and on My Orders / admin Orders (8 per page).
- **Cancel an order** (button shows only while the status is *Placed*) and a **status timeline** with the time of every step. Paid orders become *Refunded* when cancelled.
- **Profile page**: edit name, email, phone, **change password while logged in**, and **saved addresses** (pick one at checkout, or tick *Save this address*).
- **Ratings and reviews** after delivery (1-5 stars + comment). The average rating shows on restaurant cards and pages.
- **Coupons, delivery fee and minimum order** at checkout, with the offers list. Meal timings (Breakfast / Lunch / Dinner) decide when a dish can be ordered.
- **Bill** after ordering: customer name, customer ID, contact number, items, food total, coupon, delivery fee, **CGST 9% + SGST 9% (= 18% GST)** and the final total. Open it from My Orders, print / save as PDF, and it is **emailed** to the customer.
- **Forgot password** (customer and admin have separate pages) and a **show / hide eye** on every password box.

**Admin**
- **Dashboard** (`/dashboard`): today's orders, total sales, GST collected, most-ordered dish, new / in-progress orders, last-7-days sales chart.
- **Coupons** page, per-restaurant **delivery fee, minimum order and meal timings**, per-dish **meal** (All day / Breakfast / Lunch / Dinner).
- **Delete a dish = hide it** (soft delete). Only that dish is removed from the menu - the restaurant and past orders stay. Deleted dishes appear in a *Deleted dishes* list with a **Restore** button.
- Orders: filter by status, view any bill, change status (a cancelled order is locked).

**GST rule:** GST 18% is charged on *food total - coupon discount + delivery fee*, shown as CGST 9% + SGST 9%. The maths lives in one file, `backend/food/billing.py`, used by the cart preview, the saved order and the emailed bill.

## Run it (first time)

```bash
# 1) backend
cd backend
python -m venv venv
venv\Scripts\activate            # Windows   (Mac/Linux: source venv/bin/activate)
pip install -r requirements.txt
python manage.py makemigrations food
python manage.py migrate
python manage.py createsuperuser  # this is the ADMIN login - give it an email too (needed for Forgot password)
python manage.py runserver

# 2) frontend (new terminal)
cd frontend
npm install
npm run dev                       # http://localhost:5173
```

> **Upgrading from your older copy?** The database changed (new fields and tables). Easiest: delete `backend/db.sqlite3` and any files in `backend/food/migrations/` except `__init__.py`, then run the three `manage.py` commands above again. You will need to add restaurants again.
> Run the automatic checks any time with `python manage.py test` (17 tests: billing / GST, coupons, cancel, reviews, meal timings, soft delete, forgot password, dashboard, search and pagination).

### Forgot password and the emailed bill
By default emails are **printed in the backend terminal** (no email account needed). For the password reset, look for the line `>>> PASSWORD RESET LINK ...` and open that link in the browser (valid 1 hour, works once).
To send real emails, set the `EMAIL_*` variables listed in `backend/.env.example` (for Gmail use an *App password*).
- Old customer accounts **without an email** cannot use Forgot password - they log in and add the email on the **Profile** page (a yellow reminder is shown). The admin account created with `createsuperuser` needs an email too.

### Before you put it online (production checklist)
1. **Never deploy with the development settings.** Set `DJANGO_DEBUG=0` and `DJANGO_SECRET_KEY` (the server refuses to start in production mode with the demo key), plus `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `FRONTEND_URL` - see `backend/.env.example`.
2. With debug off, Django forces **HTTPS** (secure cookies, HSTS, redirect). Put the site behind HTTPS (nginx / your host). If a proxy already does the redirect, set `DJANGO_SSL_REDIRECT=0`.
3. Frontend: set `VITE_API_URL` to your backend address (`frontend/.env.example`), then `npm run build` and host the `dist` folder.
4. Run `python manage.py collectstatic`, serve with gunicorn (not `runserver`), and serve `/media/` (uploaded images) from nginx or cloud storage - Django only serves them itself in debug mode.
5. **Time zone:** `TIME_ZONE = "Asia/Kolkata"` is already set in `settings.py`, so opening hours and Breakfast / Lunch / Dinner timings use Indian time even if the server is abroad.
6. Move from SQLite to PostgreSQL for a real site.

### Payment is a DEMO
The checkout shows a *Demo payment* notice. No real money moves; everything is decided by `charge()` in `backend/food/payments.py`. When you show the project, say clearly that it is a simulated gateway. To take real payments, replace `charge()` with **Razorpay** (use *test mode* keys first): create a Razorpay order on the server, open Razorpay Checkout in React, then verify the payment signature on the server before saving the order.

## Folder structure

```
food-delivery/
  backend/
    config/            settings.py, urls.py
    food/              models.py, admin.py, serializers.py, views.py, urls.py, payments.py (payment checks + demo gateway),
                       billing.py (GST / coupon maths), emails.py (reset link + bill email), tests.py
    manage.py
  frontend/
    src/
      api.js
      main.jsx, App.jsx
      context/         CartContext.jsx, ToastContext.jsx (the success / error messages)
      components/      Navbar.jsx, ProtectedRoute.jsx, ImagePicker.jsx
      pages/           Home.jsx, RestaurantPage.jsx, Cart.jsx,
                       Checkout.jsx (payment page), Login.jsx, Register.jsx, MyOrders.jsx,
                       Profile.jsx, ForgotPassword.jsx, ResetPassword.jsx,
                       AdminLogin.jsx, AdminDashboard.jsx, Manage.jsx, ManageMenu.jsx, ManageOrders.jsx, ManageCoupons.jsx
      components/      MapPicker.jsx (the map), PasswordInput.jsx (eye icon), Bill.jsx, StatusTimeline.jsx, Pagination.jsx
```

## Requirements
Python 3.10+, Node.js 18+, Git.

## How to run the backend (Terminal 1)

```bash
cd backend
python -m venv venv
venv\Scripts\activate           # Windows
# source venv/bin/activate      # Mac / Linux
pip install -r requirements.txt
python manage.py makemigrations food
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

`createsuperuser` creates the **admin** account. Use that username and password on the app's **Admin Login** page
(http://localhost:5173/admin/login) and add restaurants and dishes there - no need to use the Django `/admin` panel.

> **Updating from the previous zip?** (new payment fields were added) Just run `python manage.py makemigrations food` and `python manage.py migrate` again (old orders become *Cash on Delivery*). No need to delete the database.
>
> **Upgrading from the older version?** The database changed (images, opening / closing time, menu section). Delete `backend/db.sqlite3`
> and any `backend/food/migrations/0*.py` files, then run the three commands above again and create the admin again.
> Uploaded images are saved in `backend/media/` (created automatically).

## How to run the frontend (Terminal 2)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 (use `localhost`, because the backend allows exactly this origin for CORS).

## API list

| Method | URL | Login needed? | What it does |
| --- | --- | --- | --- |
| POST | /api/register/ | No | Create a new customer account |
| POST | /api/login/ | No | Returns access and refresh tokens |
| POST | /api/admin/login/ | No | Admin-only login (staff accounts only) |
| GET | /api/restaurants/ | Logged in | List all open restaurants with their dishes |
| GET | /api/restaurants/1/ | Logged in | One restaurant with its menu |
| POST / PATCH / DELETE | /api/restaurants/ ... | **Admin** | Add, edit, delete a restaurant (name, cuisine, address, `image` file, `opening_time`, `closing_time`) |
| POST / PATCH / DELETE | /api/menu-items/ ... | **Admin** | Add, edit, delete a dish (`category`, name, price, `is_veg`, `image` file) |
| POST | /api/orders/ | Customer | Place an order (address, map location, `payment_method` = COD / GPAY / PHONEPE / PAYTM / UPI / CARD / NETBANKING / WALLET, plus `upi_id`, card fields, `bank` or `wallet`) |
| GET | /api/orders/ | Customer | List my orders |
| GET | /api/admin/orders/ | **Admin** | List every customer's orders |
| PATCH | /api/admin/orders/1/status/ | **Admin** | Change an order's status |

Order body:

```json
{ "restaurant": 1, "address": "12, Gandhi Street, Chennai", "latitude": 13.0418, "longitude": 80.2341, "phone": "9876543210",
  "items": [ { "menu_item": 1, "quantity": 2 } ] }
```

Restaurant and dish requests are sent as `multipart/form-data` (because of the image file). The server refuses an order when the restaurant is closed.
The server calculates the total from database prices. The login token lasts 12 hours, so log in again if you get 401.
