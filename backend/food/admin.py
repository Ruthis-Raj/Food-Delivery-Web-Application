from django.contrib import admin
from .models import Address, Coupon, MenuItem, Order, OrderItem, Restaurant, Review


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ['id', 'user', 'restaurant', 'total', 'gst', 'status', 'payment_method', 'payment_status', 'created_at']
    list_editable = ['status']
    inlines = [OrderItemInline]


@admin.register(Restaurant)
class RestaurantAdmin(admin.ModelAdmin):
    list_display = ['name', 'cuisine', 'opening_time', 'closing_time', 'is_open', 'delivery_fee', 'min_order']


@admin.register(MenuItem)
class MenuItemAdmin(admin.ModelAdmin):
    list_display = ['name', 'restaurant', 'category', 'price', 'is_veg', 'meal', 'is_available', 'is_deleted']
    list_filter = ['is_deleted', 'meal']


admin.site.register(Coupon)
admin.site.register(Review)
admin.site.register(Address)
