"""Decoradores de acceso de las pantallas de Celiaquia."""

from django.contrib.auth.decorators import login_required

from core.decorators import permissions_any_required


def permisos_con_sesion(permission_codes):
    """Sin sesion redirige al login con `?next=`; con sesion y sin permiso, 403 (D10).

    `permissions_any_required` responde 403 tambien a quien no inicio sesion, y
    asi un link directo al modulo no llevaba al login.
    """

    def decorator(view_func):
        return login_required(permissions_any_required(permission_codes)(view_func))

    return decorator
