"""Credencial exclusiva de la integración entre servidores."""

from secrets import compare_digest

from django.conf import settings
from rest_framework.permissions import BasePermission


class HasCreditoFiscalKey(BasePermission):
    def has_permission(self, request, view):
        key = settings.CREDITO_FISCAL_API_KEY
        supplied = request.headers.get("Authorization", "")
        return len(key) >= 32 and compare_digest(
            supplied.encode(), f"Api-Key {key}".encode()
        )
