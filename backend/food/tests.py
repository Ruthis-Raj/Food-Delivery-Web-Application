from food.models import Order
"""Run with:  python manage.py test
These tests check the main rules: billing / GST, coupons, cancel, meal timings, soft delete, forgot password, dashboard."""
import datetime
import re
from decimal import Decimal

from django.contrib.auth.models import User
from django.core import mail
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import Coupon, MenuItem, Profile, Restaurant

ALL_DAY = dict(opening_time=datetime.time(0, 0), closing_time=datetime.time(23, 59))


def pay_cod(restaurant, items, **extra):
    return dict(restaurant=restaurant.id, address='12 Anna Salai, Chennai', phone='9876543210',
                payment_method='COD', items=[{'menu_item': m.id, 'quantity': q} for m, q in items], **extra)


class BaseCase(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user('boss', 'boss@example.com', 'adminpass1', is_staff=True)
        self.user = User.objects.create_user('ruthis', 'ruthis@example.com', 'secret123', first_name='Ruthis')
        Profile.objects.create(user=self.user, role='customer', phone='9000000000')
        self.owner = User.objects.create_user('kitchen1', 'kitchen1@example.com', 'restpass1', first_name='Owner')
        Profile.objects.create(user=self.owner, role='restaurant', phone='9111111111')
        self.rider = User.objects.create_user('rider1', 'rider1@example.com', 'riderpass1', first_name='Rider')
        Profile.objects.create(user=self.rider, role='rider', phone='9222222222',
                               vehicle_type='Motorcycle / Bike', vehicle_number='TN09AB1234', is_rider_online=True)
        self.rest = Restaurant.objects.create(owner=self.owner, name='Saravana', cuisine='South Indian', address='Madurai',
                                              delivery_fee=Decimal('30'), min_order=Decimal('100'), **ALL_DAY)
        self.dosa = MenuItem.objects.create(restaurant=self.rest, name='Masala Dosa', price=Decimal('100'))
        self.chicken = MenuItem.objects.create(restaurant=self.rest, name='Chicken 65', price=Decimal('200'), is_veg=False)

    def login(self, user):
        self.client.force_authenticate(user)


class AuthTests(BaseCase):
    def test_login_messages_and_roles(self):
        r = self.client.post('/api/login/', {'username': 'ruthis', 'password': 'wrong'})
        self.assertEqual(r.status_code, 401)
        self.assertIn('wrong password', r.data['detail'])
        self.assertEqual(self.client.post('/api/login/', {'username': 'ruthis', 'password': 'secret123'}).data['role'], 'customer')
        # cross-role login attempts must be rejected
        self.assertEqual(self.client.post('/api/login/', {'username': 'boss', 'password': 'adminpass1'}).status_code, 400)
        self.assertEqual(self.client.post('/api/login/', {'username': 'kitchen1', 'password': 'restpass1'}).status_code, 400)
        self.assertEqual(self.client.post('/api/login/', {'username': 'rider1', 'password': 'riderpass1'}).status_code, 400)
        self.assertEqual(self.client.post('/api/restaurant/login/', {'username': 'ruthis', 'password': 'secret123'}).status_code, 400)
        self.assertEqual(self.client.post('/api/rider/login/', {'username': 'ruthis', 'password': 'secret123'}).status_code, 400)
        # valid role logins
        rest_res = self.client.post('/api/restaurant/login/', {'username': 'kitchen1', 'password': 'restpass1'})
        self.assertEqual(rest_res.status_code, 200)
        self.assertEqual(rest_res.data['role'], 'restaurant')
        self.assertEqual(rest_res.data['restaurant_id'], self.rest.id)
        rider_res = self.client.post('/api/rider/login/', {'username': 'rider1', 'password': 'riderpass1'})
        self.assertEqual(rider_res.status_code, 200)
        self.assertEqual(rider_res.data['role'], 'rider')
        self.assertEqual(self.client.post('/api/admin/login/', {'username': 'boss', 'password': 'adminpass1'}).data['role'], 'admin')

    def test_separate_restaurant_and_rider_register(self):
        rest_reg = self.client.post('/api/restaurant/register/', {
            'username': 'newkitchen', 'first_name': 'Kumar', 'email': 'newk@example.com',
            'phone': '9888888888', 'password': 'password1',
            'restaurant_name': 'Anand Bhavan', 'cuisine': 'Veg', 'kitchen_address': 'Chennai',
            'fssai_license': '12345678901234',
        }, format='json')
        self.assertEqual(rest_reg.status_code, 201, rest_reg.data)
        self.assertEqual(rest_reg.data['role'], 'restaurant')
        self.assertEqual(rest_reg.data['restaurant_name'], 'Anand Bhavan')

        rider_reg = self.client.post('/api/rider/register/', {
            'username': 'newrider', 'first_name': 'Surya', 'email': 'newr@example.com',
            'phone': '9777777777', 'password': 'password1',
            'vehicle_type': 'Scooter', 'vehicle_number': 'tn09xy9999', 'emergency_contact': '9666666666',
        }, format='json')
        self.assertEqual(rider_reg.status_code, 201, rider_reg.data)
        self.assertEqual(rider_reg.data['role'], 'rider')

    def test_register_needs_unique_email(self):
        ok = self.client.post('/api/register/', {'username': 'new', 'email': 'new@example.com', 'password': 'abcdef'})
        self.assertEqual(ok.status_code, 201)
        dup = self.client.post('/api/register/', {'username': 'new2', 'email': 'NEW@example.com', 'password': 'abcdef'})
        self.assertEqual(dup.status_code, 400)
        self.assertEqual(self.client.post('/api/register/', {'username': 'x', 'password': 'abcdef'}).status_code, 400)


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend', FRONTEND_URL='http://site')
class ForgotPasswordTests(BaseCase):
    def reset_flow(self, identifier, role, old, new):
        r = self.client.post('/api/forgot-password/', {'identifier': identifier, 'role': role})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        m = re.search(r'/reset-password/([^/]+)/([^?\s]+)\?role=' + role, mail.outbox[0].body)
        self.assertTrue(m, mail.outbox[0].body)
        uid, token = m.groups()
        bad = self.client.post('/api/reset-password/', {'uid': uid, 'token': 'wrong', 'password': new})
        self.assertEqual(bad.status_code, 400)
        good = self.client.post('/api/reset-password/', {'uid': uid, 'token': token, 'password': new})
        self.assertEqual(good.status_code, 200)
        # the same link cannot be used twice
        self.assertEqual(self.client.post('/api/reset-password/', {'uid': uid, 'token': token, 'password': 'another1'}).status_code, 400)
        path = '/api/admin/login/' if role == 'admin' else '/api/login/'
        self.assertEqual(self.client.post(path, {'username': identifier if '@' not in identifier else
                                                 User.objects.get(email=identifier).username, 'password': new}).status_code, 200)

    def test_customer_reset_by_username(self):
        self.reset_flow('ruthis', 'customer', 'secret123', 'newpass99')

    def test_admin_reset_by_email(self):
        self.reset_flow('boss@example.com', 'admin', 'adminpass1', 'adminnew9')

    def test_role_is_respected_and_unknown_user_gets_same_answer(self):
        self.client.post('/api/forgot-password/', {'identifier': 'boss', 'role': 'customer'})  # admin on the customer page
        r = self.client.post('/api/forgot-password/', {'identifier': 'nobody'})
        self.assertEqual(len(mail.outbox), 0)
        self.assertEqual(r.status_code, 200)

    def test_old_account_without_email_gets_no_mail(self):
        User.objects.create_user('old', '', 'oldpass12')
        self.client.post('/api/forgot-password/', {'identifier': 'old'})
        self.assertEqual(len(mail.outbox), 0)


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class OrderTests(BaseCase):
    def test_bill_gst_split_coupon_and_email(self):
        Coupon.objects.create(code='save10', discount_type='PERCENT', value=10, min_order=100)
        self.login(self.user)
        # food 100*2 + 200 = 400, coupon 10% = 40, base fee (0-3 km) 20 -> taxable 380, CGST 34.20, SGST 34.20, total 448.40
        r = self.client.post('/api/orders/', pay_cod(self.rest, [(self.dosa, 2), (self.chicken, 1)], coupon_code='save10'), format='json')
        self.assertEqual(r.status_code, 201, r.data)
        d = r.data
        self.assertEqual(Decimal(d['subtotal']), Decimal('400.00'))
        self.assertEqual(Decimal(d['discount']), Decimal('40.00'))
        self.assertEqual(Decimal(d['delivery_fee']), Decimal('20.00'))
        self.assertEqual(Decimal(d['cgst']), Decimal('34.20'))
        self.assertEqual(Decimal(d['sgst']), Decimal('34.20'))
        self.assertEqual(Decimal(d['gst']), Decimal('68.40'))
        self.assertEqual(Decimal(d['total']), Decimal('448.40'))
        self.assertEqual((d['customer_name'], d['customer_id']), ('Ruthis', self.user.id))
        self.assertEqual([h['status'] for h in d['history']], ['PLACED'])
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('448.40', mail.outbox[0].body)
        self.assertIn('CGST 9%', mail.outbox[0].body)

    def test_preview_matches_order(self):
        self.login(self.user)
        body = {'restaurant': self.rest.id, 'items': [{'menu_item': self.dosa.id, 'quantity': 3}], 'coupon_code': 'nope'}
        p = self.client.post('/api/bill-preview/', body, format='json').data
        self.assertTrue(p['coupon_error'])
        self.assertEqual(Decimal(p['total']), Decimal('377.60'))   # (300 + 20) * 1.18

    def test_distance_delivery_charge_slabs(self):
        self.login(self.user)
        for km, expected_fee in [
            (2.0, '20.00'),
            (3.0, '20.00'),
            (3.1, '35.00'),
            (6.0, '35.00'),
            (6.1, '50.00'),
            (10.0, '50.00'),
            (10.1, '60.00'),
            (12.0, '60.00'),
            (14.0, '80.00'),  # 70 + (14 - 12) * 5
        ]:
            p = self.client.post('/api/bill-preview/', {
                'restaurant': self.rest.id,
                'items': [{'menu_item': self.dosa.id, 'quantity': 2}],
                'distance_km': km,
            }, format='json').data
            self.assertEqual(Decimal(p['delivery_fee']), Decimal(expected_fee), f'km={km}')

        # Haversine coordinates check (~5 km apart)
        self.rest.latitude, self.rest.longitude = 13.0827, 80.2707
        self.rest.save()
        o = self.client.post('/api/orders/', pay_cod(
            self.rest, [(self.dosa, 2)], latitude=13.0400, longitude=80.2500
        ), format='json')
        self.assertEqual(o.status_code, 201, o.data)
        self.assertEqual(Decimal(o.data['delivery_fee']), Decimal('35.00'))
        self.assertGreater(Decimal(o.data['distance_km']), Decimal('3.00'))
        self.assertLessEqual(Decimal(o.data['distance_km']), Decimal('6.00'))

        # Missing delivery pin when restaurant has coordinates is rejected
        no_pin = self.client.post('/api/orders/', pay_cod(self.rest, [(self.dosa, 2)]), format='json')
        self.assertEqual(no_pin.status_code, 400)

        # Beyond 20 km (~26 km away) is blocked in preview and order creation
        far_preview = self.client.post('/api/bill-preview/', {
            'restaurant': self.rest.id,
            'items': [{'menu_item': self.dosa.id, 'quantity': 2}],
            'latitude': 12.8500, 'longitude': 80.2707,
        }, format='json').data
        self.assertFalse(far_preview['within_delivery_radius'])
        self.assertIn('20 km', far_preview['delivery_radius_error'])

        far_order = self.client.post('/api/orders/', pay_cod(
            self.rest, [(self.dosa, 2)], latitude=12.8500, longitude=80.2707
        ), format='json')
        self.assertEqual(far_order.status_code, 400)
        self.assertIn('20 km', str(far_order.data))

        # Nearby restaurant list filter (?lat=&lng=) hides restaurants > 20 km away
        near_list = self.client.get('/api/restaurants/?lat=13.0400&lng=80.2500').data['results']
        self.assertEqual(len(near_list), 1)
        self.assertEqual(Decimal(near_list[0]['estimated_delivery_fee']), Decimal('35.00'))
        far_list = self.client.get('/api/restaurants/?lat=12.8500&lng=80.2707').data['results']
        self.assertEqual(len(far_list), 0)

    def test_min_order_and_bad_coupon(self):
        self.login(self.user)
        self.rest.min_order = Decimal('150'); self.rest.save()
        r = self.client.post('/api/orders/', pay_cod(self.rest, [(self.dosa, 1)]), format='json')
        self.assertEqual(r.status_code, 400)
        self.assertIn('Minimum order', str(r.data))
        r = self.client.post('/api/orders/', pay_cod(self.rest, [(self.chicken, 1)], coupon_code='FAKE'), format='json')
        self.assertEqual(r.status_code, 400)

    def test_cancel_only_while_placed_and_refund(self):
        self.login(self.user)
        body = pay_cod(self.rest, [(self.chicken, 1)])
        body.update(payment_method='CARD', card_number='4242424242424242', card_expiry='12/39', card_cvv='123', card_name='R')
        paid = self.client.post('/api/orders/', body, format='json').data
        self.assertEqual(paid['payment_status'], 'PAID')
        c = self.client.post(f"/api/orders/{paid['id']}/cancel/")
        self.assertEqual(c.status_code, 200)
        self.assertEqual((c.data['status'], c.data['payment_status']), ('CANCELLED', 'REFUNDED'))
        self.assertEqual([h['status'] for h in c.data['history']], ['PLACED', 'CANCELLED'])
        # a second order that the admin already moved on cannot be cancelled
        o2 = self.client.post('/api/orders/', pay_cod(self.rest, [(self.chicken, 1)]), format='json').data
        self.login(self.admin)
        self.client.patch(f"/api/admin/orders/{o2['id']}/status/", {'status': 'CANCELLED'}, format='json')
        self.login(self.user)
        self.assertEqual(self.client.post(f"/api/orders/{o2['id']}/cancel/").status_code, 400)
        # nobody else can cancel it
        other = User.objects.create_user('other', 'o@example.com', 'pass1234')
        self.login(other)
        self.assertEqual(self.client.post(f"/api/orders/{o2['id']}/cancel/").status_code, 404)

    def test_review_after_delivery_and_rating(self):
        self.login(self.user)
        o = self.client.post('/api/orders/', pay_cod(self.rest, [(self.chicken, 1)]), format='json').data
        self.assertEqual(self.client.post(f"/api/orders/{o['id']}/review/", {'rating': 5}).status_code, 400)  # not delivered yet
        self.login(self.admin)
        order = Order.objects.get(pk=o['id'])
        order.set_status('DELIVERED')
        d = {'payment_status': order.payment_status}
        self.assertEqual(d['payment_status'], 'PAID')   # cash collected
        self.login(self.user)
        self.assertEqual(self.client.post(f"/api/orders/{o['id']}/review/", {'rating': 4, 'comment': 'Tasty'}).status_code, 201)
        self.assertEqual(self.client.post(f"/api/orders/{o['id']}/review/", {'rating': 4}).status_code, 400)
        rest = self.client.get(f'/api/restaurants/{self.rest.id}/').data
        self.assertEqual((rest['avg_rating'], rest['review_count']), (4.0, 1))
        self.assertEqual(self.client.get(f'/api/restaurants/{self.rest.id}/reviews/').data[0]['comment'], 'Tasty')

    def test_meal_timing_blocks_order(self):
        self.login(self.user)
        now = timezone.localtime()
        away = (now + datetime.timedelta(hours=6)).time()
        self.rest.breakfast_start = away
        self.rest.breakfast_end = (now + datetime.timedelta(hours=7)).time()
        self.rest.save()
        idli = MenuItem.objects.create(restaurant=self.rest, name='Idli', price=Decimal('150'), meal='BREAKFAST')
        dish = self.client.get(f'/api/restaurants/{self.rest.id}/').data['items']
        self.assertFalse([i for i in dish if i['name'] == 'Idli'][0]['available_now'])
        r = self.client.post('/api/orders/', pay_cod(self.rest, [(idli, 1)]), format='json')
        self.assertEqual(r.status_code, 400)
        self.assertIn('Breakfast', str(r.data))


class RestaurantAndRiderTests(BaseCase):
    def test_only_owning_restaurant_can_crud_food_and_meal_timings(self):
        self.login(self.user)
        o = self.client.post('/api/orders/', pay_cod(self.rest, [(self.dosa, 2)]), format='json')
        self.assertEqual(o.status_code, 201)

        # Customer, Rider, and Admin CANNOT create, update, or delete menu items or restaurant timings
        for non_owner in (self.user, self.rider, self.admin):
            self.login(non_owner)
            self.assertEqual(self.client.post('/api/menu-items/', {
                'restaurant': self.rest.id, 'name': 'Idli', 'price': '50'
            }, format='json').status_code, 403)
            self.assertEqual(self.client.patch(f'/api/menu-items/{self.dosa.id}/', {'price': '99'}).status_code, 403)
            self.assertEqual(self.client.delete(f'/api/menu-items/{self.dosa.id}/').status_code, 403)
            self.assertEqual(self.client.patch(f'/api/restaurants/{self.rest.id}/', {'breakfast_start': '06:30'}).status_code, 403)

        # Another restaurant owner CANNOT edit this restaurant's food or details
        other_owner = User.objects.create_user('kitchen2', 'k2@example.com', 'pass1234')
        Profile.objects.create(user=other_owner, role='restaurant', phone='9333333333')
        self.login(other_owner)
        self.assertEqual(self.client.delete(f'/api/menu-items/{self.dosa.id}/').status_code, 403)

        # Owning restaurant CAN create, update, soft-delete, restore dishes and update meal timings
        self.login(self.owner)
        created = self.client.post('/api/menu-items/', {
            'restaurant': self.rest.id, 'category': 'Breakfast', 'name': 'Pongal', 'price': '80', 'meal': 'BREAKFAST'
        }, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(self.client.patch(f"/api/menu-items/{created.data['id']}/", {'price': '90'}).status_code, 200)
        self.assertEqual(self.client.patch(f'/api/restaurants/{self.rest.id}/', {'breakfast_start': '06:30'}).status_code, 200)

        self.assertEqual(self.client.delete(f'/api/menu-items/{self.dosa.id}/').status_code, 204)
        self.assertTrue(Restaurant.objects.filter(id=self.rest.id).exists())
        names = [i['name'] for i in self.client.get(f'/api/restaurants/{self.rest.id}/').data['items']]
        self.assertNotIn('Masala Dosa', names)
        hidden = self.client.get(f'/api/menu-items/?deleted=1&restaurant={self.rest.id}').data
        self.assertEqual([h['name'] for h in hidden], ['Masala Dosa'])
        self.assertEqual(self.client.post(f'/api/menu-items/{self.dosa.id}/restore/').status_code, 200)

    def test_restaurant_dashboard_and_rider_delivery_flow(self):
        self.login(self.user)
        order = self.client.post('/api/orders/', pay_cod(self.rest, [(self.dosa, 2)]), format='json').data

        def move(portal, status):
            return self.client.patch(f"/api/{portal}/orders/{order['id']}/status/", {'status': status}, format='json')

        # hotel cannot start before a rider accepts
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/restaurant/dashboard/').data['orders_today'], 1)
        self.assertEqual(move('restaurant', 'PREPARING').status_code, 400)

        self.login(self.rider)
        accepted = self.client.post(f"/api/rider/orders/{order['id']}/accept/")
        self.assertEqual((accepted.data['status'], accepted.data['rider_name']), ('RIDER_ACCEPTED', 'Rider'))
        self.assertEqual(move('rider', 'DELIVERED').status_code, 400)

        self.login(self.owner)
        self.assertEqual(move('restaurant', 'OUT_FOR_DELIVERY').status_code, 400)   # no skipping
        self.assertEqual(move('restaurant', 'PREPARING').status_code, 200)
        self.assertEqual(move('restaurant', 'OUT_FOR_DELIVERY').status_code, 200)
        self.assertEqual(move('restaurant', 'DELIVERED').status_code, 400)          # rider only

        self.login(self.rider)
        delivered = move('rider', 'DELIVERED')
        self.assertEqual(delivered.data['payment_status'], 'PAID')
        self.assertEqual([h['status'] for h in delivered.data['history']],
                         ['PLACED', 'RIDER_ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'])

        rider_stats = self.client.get('/api/rider/dashboard/').data
        self.assertEqual(rider_stats['delivered_today'], 1)
        self.assertEqual(Decimal(rider_stats['earnings_today']), Decimal('20.00'))

    def test_dashboard(self):
        self.login(self.user)
        self.client.post('/api/orders/', pay_cod(self.rest, [(self.dosa, 2), (self.chicken, 1)]), format='json')   # 400 + 20 = 420 -> 495.60
        o2 = self.client.post('/api/orders/', pay_cod(self.rest, [(self.dosa, 1)]), format='json').data           # 120 -> 141.60
        self.client.post(f"/api/orders/{o2['id']}/cancel/")
        self.login(self.admin)
        d = self.client.get('/api/admin/dashboard/').data
        self.assertEqual(d['orders_today'], 1)
        self.assertEqual(d['cancelled_today'], 1)
        self.assertEqual(Decimal(d['sales_today']), Decimal('495.60'))
        self.assertEqual(Decimal(d['gst_today']), Decimal('75.60'))
        self.assertEqual(d['top_dish_today']['name'], 'Masala Dosa')
        self.assertEqual(d['top_dish_today']['quantity'], 2)
        self.login(self.user)
        self.assertEqual(self.client.get('/api/admin/dashboard/').status_code, 403)


class ListTests(BaseCase):
    def test_search_filter_sort_pagination(self):
        pizza = Restaurant.objects.create(name='Pizza Hub', cuisine='Italian', address='Chennai', delivery_fee=Decimal('10'), **ALL_DAY)
        MenuItem.objects.create(restaurant=pizza, name='Margherita', price=Decimal('250'))
        for n in range(10):
            Restaurant.objects.create(name=f'Extra {n}', cuisine='Chinese', address='X', **ALL_DAY)
        self.login(self.user)
        page1 = self.client.get('/api/restaurants/').data
        self.assertEqual((page1['count'], len(page1['results'])), (12, 9))
        self.assertEqual(len(self.client.get('/api/restaurants/?page=2').data['results']), 3)
        hit = self.client.get('/api/restaurants/?search=margherita').data['results']
        self.assertEqual([r['name'] for r in hit], ['Pizza Hub'])
        self.assertEqual(hit[0]['matched_dishes'], ['Margherita'])
        self.assertEqual(self.client.get('/api/restaurants/?cuisine=italian').data['count'], 1)
        self.assertEqual(self.client.get('/api/restaurants/?veg=1&search=Saravana').data['count'], 0)  # Saravana has non-veg
        self.assertEqual(self.client.get('/api/restaurants/?veg=1&search=Pizza').data['count'], 1)
        by_fee = self.client.get('/api/restaurants/?ordering=delivery_fee').data['results']
        self.assertEqual(by_fee[0]['name'], 'Pizza Hub')
        self.assertEqual(self.client.get('/api/restaurants/?open=1').data['count'], 12)
        self.assertEqual(self.client.get('/api/restaurants/?page_size=100').data['count'], 12)

    def test_orders_are_paginated_and_private(self):
        self.login(self.user)
        for _ in range(10):
            self.client.post('/api/orders/', pay_cod(self.rest, [(self.chicken, 1)]), format='json')
        data = self.client.get('/api/orders/').data
        self.assertEqual((data['count'], len(data['results'])), (10, 8))
        self.login(User.objects.create_user('other', 'o@example.com', 'pass1234'))
        self.assertEqual(self.client.get('/api/orders/').data['count'], 0)


class ProfileTests(BaseCase):
    def test_profile_password_and_addresses(self):
        self.login(self.user)
        r = self.client.patch('/api/profile/', {'first_name': 'Raj', 'phone': '9000000001', 'email': 'raj@example.com'}, format='json')
        self.assertEqual((r.data['first_name'], r.data['phone'], r.data['email']), ('Raj', '9000000001', 'raj@example.com'))
        self.assertEqual(self.client.patch('/api/profile/', {'email': 'boss@example.com'}, format='json').status_code, 400)
        self.assertEqual(self.client.post('/api/profile/change-password/', {'old_password': 'bad', 'new_password': 'newpass1'}).status_code, 400)
        self.assertEqual(self.client.post('/api/profile/change-password/', {'old_password': 'secret123', 'new_password': 'newpass1'}).status_code, 200)
        self.assertTrue(User.objects.get(pk=self.user.pk).check_password('newpass1'))
        a = self.client.post('/api/addresses/', {'label': 'Home', 'address': '1 Main Rd', 'phone': '9000000001'}, format='json')
        self.assertEqual(a.status_code, 201)
        self.assertEqual(len(self.client.get('/api/addresses/').data), 1)
        self.login(self.admin)
        self.assertEqual(len(self.client.get('/api/addresses/').data), 0)   # addresses are private per user
