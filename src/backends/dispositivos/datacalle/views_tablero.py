"""Tablero de DataCalle (personas en situación de calle).

La vista es delgada: decide el alcance del usuario y le pide al service los datos
ya recortados. El alcance se aplica en el servidor, nunca solo en la pantalla.

El acceso lo da Datos desde "Administración de tableros" (asignaciones de #2912,
individuales o por audiencia): el alcance se consulta al núcleo en cada solicitud
(``core.services.alcance_tablero_remoto``). No hay permisos propios del tablero:
sin asignación nacional o provincial no se entra, ni por el menú ni por el
enlace directo.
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

CODIGO_TABLERO = "datacalle"


@method_decorator(never_cache, name="dispatch")
class TableroDataCalleView(TemplateView):
    template_name = "datacalle/tablero.html"
    http_method_names = ["get", "head"]
    # None = todo el país; lista = solo esas provincias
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
    """Autoriza antes de responder; sin acceso, cualquier método da 403.

    ``inactiva`` (la política del tablero apagada en el núcleo) también deniega:
    no hay un sistema de permisos alternativo.
    """
    if not request.user.is_authenticated:
        return redirect_to_login(request.get_full_path())
    if not request.user.is_active:
        raise PermissionDenied
    estado, provincias_concedidas = alcance_tablero_remoto(request, CODIGO_TABLERO)
    if estado == "no_disponible":
        return HttpResponse("El servicio no está disponible.", status=503)
    if estado not in ("nacional", "provincial"):
        raise PermissionDenied
    provincias = None if estado == "nacional" else list(provincias_concedidas)
    if request.method not in ("GET", "HEAD"):
        return HttpResponseNotAllowed(["GET", "HEAD"])
    return TableroDataCalleView.as_view(provincias=provincias)(request, *args, **kwargs)
