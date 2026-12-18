from rest_framework import permissions

from .models import MenuItem, Restaurant, get_user_role


class IsRestaurantOwnerOrReadOnly(permissions.BasePermission):
    """Any authenticated user can read; ONLY the owning restaurant account can create, update, or delete."""

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return get_user_role(request.user) == 'restaurant'

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        if get_user_role(request.user) != 'restaurant':
            return False
        if isinstance(obj, Restaurant):
            return obj.owner_id == request.user.id
        if isinstance(obj, MenuItem):
            return obj.restaurant.owner_id == request.user.id
        return False


class IsRestaurantUser(permissions.BasePermission):
    """Allows access only to authenticated restaurant partner accounts."""

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and get_user_role(request.user) == 'restaurant')


class IsRiderUser(permissions.BasePermission):
    """Allows access only to authenticated rider partner accounts."""

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and get_user_role(request.user) == 'rider')
