"""Tablero de DataCalle (personas en situación de calle).

La vista es delgada: decide el alcance del usuario y le pide al service los datos
ya recortados. El alcance se aplica en el servidor, nunca solo en la pantalla.

El alcance sale del núcleo (asignaciones de "Administración de tableros", ver
``core.services.alcance_tablero_remoto``). Mientras la política del tablero
("datacalle") esté inactiva, rige la anterior: permiso ``view_tablero_datacalle``
y provincias completas del alcance territorial del perfil.
"""

from django.contrib.auth.views import redirect_to_login
from django.core.exceptions import PermissionDenied
from django.http import HttpResponse, HttpResponseNotAllowed
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.generic import TemplateView

from core.models import Provincia
from core.services.alcance_tablero_remoto import alcance_tablero_remoto
from datacalle.services.tablero import construir_tablero
from users.territorial_scope import get_full_province_scope_ids, is_territorial_user

CODIGO_TABLERO = "datacalle"
PERMISO_TABLERO = "datacalle.view_tablero_datacalle"
PERMISO_NACIONAL = "datacalle.view_tablero_datacalle_nacional"


def provincias_del_tablero(user):
    """Provincias que el usuario puede ver con la política anterior.

    - ``None``: todo el país (superusuario o permiso ``..._nacional``).
    - lista de ids: un usuario provincial ve sus provincias completas, cargadas
      en el alcance territorial de su perfil. El alcance llega hasta provincia:
      un alcance solo por municipio no habilita la provincia entera.
    - lista vacía: sin alcance (se muestra un aviso, sin datos).
    """
    if user.is_superuser or user.has_perm(PERMISO_NACIONAL):
        return None
    if is_territorial_user(user):
        return get_full_province_scope_ids(user)
    return []


@method_decorator(never_cache, name="dispatch")
class TableroDataCalleView(TemplateView):
    template_name = "datacalle/tablero.html"
    http_method_names = ["get", "head"]
    # None = todo el país; lista = esas provincias (vacía = sin alcance)
    provincias = ()

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        provincias = self.provincias
        nacional = provincias is None
        con_alcance = nacional or bool(provincias)
        context["tablero_datos"] = (
            construir_tablero(provincias) if con_alcance else None
        )
        context["tablero_alcance"] = {
            "nacional": nacional,
            "provincias": (
                []
                if nacional
                else sorted(
                    Provincia.objects.filter(id__in=provincias).values_list(
                        "nombre", flat=True
                    )
                )
            ),
        }
        return context


@never_cache
def tablero(request, *args, **kwargs):
    """Autoriza antes de responder; sin permiso, cualquier método da 403."""
    if not request.user.is_authenticated:
        return redirect_to_login(request.get_full_path())
    if not request.user.is_active:
        raise PermissionDenied
    estado, provincias_concedidas = alcance_tablero_remoto(request, CODIGO_TABLERO)
    if estado == "no_disponible":
        return HttpResponse("El servicio no está disponible.", status=503)
    if estado == "denegado":
        raise PermissionDenied
    if estado == "inactiva":
        if not request.user.has_perm(PERMISO_TABLERO):
            raise PermissionDenied
        provincias = provincias_del_tablero(request.user)
    elif estado == "nacional":
        provincias = None
    else:
        provincias = list(provincias_concedidas)
    if request.method not in ("GET", "HEAD"):
        return HttpResponseNotAllowed(["GET", "HEAD"])
    return TableroDataCalleView.as_view(provincias=provincias)(request, *args, **kwargs)
