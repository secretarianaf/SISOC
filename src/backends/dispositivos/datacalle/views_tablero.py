"""Tablero de DataCalle (personas en situación de calle).

La vista es delgada: decide el alcance del usuario y le pide al service los datos
ya recortados. El alcance se aplica en el servidor, nunca solo en la pantalla.
"""

from django.contrib.auth.mixins import LoginRequiredMixin
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.generic import TemplateView

from core.models import Provincia
from datacalle.services.tablero import construir_tablero
from users.territorial_scope import get_full_province_scope_ids, is_territorial_user

PERMISO_TABLERO = "datacalle.view_tablero_datacalle"
PERMISO_NACIONAL = "datacalle.view_tablero_datacalle_nacional"


def provincias_del_tablero(user):
    """Provincias que el usuario puede ver en el tablero.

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
class TableroDataCalleView(LoginRequiredMixin, TemplateView):
    template_name = "datacalle/tablero.html"
    http_method_names = ["get", "head"]

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        provincias = provincias_del_tablero(self.request.user)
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
