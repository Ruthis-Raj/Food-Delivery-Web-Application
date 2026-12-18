from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views

router = DefaultRouter()
router.register('restaurants', views.RestaurantViewSet, basename='restaurant')
router.register('menu-items', views.MenuItemViewSet, basename='menuitem')
router.register('coupons', views.CouponViewSet, basename='coupon')
router.register('addresses', views.AddressViewSet, basename='address')

urlpatterns = [
    # customer auth
    path('register/', views.RegisterView.as_view()),
    path('customer/register/', views.RegisterView.as_view()),
    path('login/', views.CustomerLoginView.as_view()),
    path('customer/login/', views.CustomerLoginView.as_view()),

    # restaurant partner auth & portal
    path('restaurant/register/', views.RestaurantRegisterView.as_view()),
    path('restaurant/login/', views.RestaurantLoginView.as_view()),
    path('restaurant/my/', views.MyRestaurantView.as_view()),
    path('restaurant/dashboard/', views.RestaurantDashboardView.as_view()),
    path('restaurant/orders/', views.RestaurantOrderList.as_view()),
    path('restaurant/orders/<int:pk>/status/', views.RestaurantOrderStatus.as_view()),

    # rider partner auth & portal
    path('rider/register/', views.RiderRegisterView.as_view()),
    path('rider/login/', views.RiderLoginView.as_view()),
    path('rider/dashboard/', views.RiderDashboardView.as_view()),
    path('rider/availability/', views.RiderAvailabilityView.as_view()),
    path('rider/available-orders/', views.RiderAvailableOrdersView.as_view()),
    path('rider/my-orders/', views.RiderMyOrdersView.as_view()),
    path('rider/orders/<int:pk>/accept/', views.RiderAcceptOrderView.as_view()),
    path('rider/orders/<int:pk>/status/', views.RiderOrderStatusView.as_view()),

    # admin auth & portal
    path('admin/login/', views.AdminLoginView.as_view()),
    path('admin/orders/', views.AdminOrderList.as_view()),
    path('admin/orders/<int:pk>/status/', views.AdminOrderStatus.as_view()),
    path('admin/dashboard/', views.AdminDashboardView.as_view()),

    # shared auth & profile
    path('check-availability/', views.CheckAvailabilityView.as_view()),
    path('forgot-password/', views.ForgotPasswordView.as_view()),
    path('reset-password/', views.ResetPasswordView.as_view()),
    path('profile/', views.ProfileView.as_view()),
    path('profile/change-password/', views.ChangePasswordView.as_view()),

    # customer ordering
    path('bill-preview/', views.BillPreviewView.as_view()),
    path('orders/', views.OrderListCreate.as_view()),
    path('orders/<int:pk>/cancel/', views.OrderCancelView.as_view()),
    path('orders/<int:pk>/review/', views.OrderReviewView.as_view()),
    path('', include(router.urls)),
]
