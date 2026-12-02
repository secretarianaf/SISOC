"""Botón "Días de apertura" del legajo del CDI (#3013).

Se hizo como el botón "Estado" (``views_estado_centro``), en una vista
class-based: recibe el POST del modal y vuelve al legajo con un mensaje.
"""

from django.contrib import messages
from django.contrib.auth.mixins import LoginRequiredMixin
from django.core.exceptions import PermissionDenied, ValidationError
from django.shortcuts import redirect
from django.urls import reverse
from django.views import View

from centrodeinfancia.access import (
    get_object_scoped_cdi_or_404,
    puede_cambiar_dias_apertura_cdi,
)
from centrodeinfancia.models import CentroDeInfancia
from centrodeinfancia.services_dias_apertura import (
    declarar_dias_apertura,
    periodo_desde_post,
)

SIN_PERMISO = "No tenés permiso para declarar los días de apertura del CDI."


class DeclararDiasAperturaCDIView(LoginRequiredMixin, View):
    """Guarda el Sí/No del mes elegido en el modal.

    Espera el mes en los desplegables ``anio`` y ``mes`` (o ``periodo`` como
    "AAAA-MM") y ``abrio_90`` ("si" o "no"). Sin permiso responde 403; un CDI fuera del
    alcance territorial, 404. Un dato inválido vuelve al legajo con el error.
    """

    http_method_names = ["post"]
    raise_exception = True

    def post(self, request, pk):
        if not puede_cambiar_dias_apertura_cdi(request.user):
            raise PermissionDenied(SIN_PERMISO)
        centro = get_object_scoped_cdi_or_404(
            CentroDeInfancia.objects.all(), request.user, pk=pk
        )
        try:
            registro, cambiado = declarar_dias_apertura(
                actor=request.user,
                centro=centro,
                periodo=periodo_desde_post(request.POST),
                abrio_90=request.POST.get("abrio_90", ""),
            )
        except ValidationError as exc:
            messages.error(request, " ".join(exc.messages))
        else:
            if cambiado:
                valor = "Sí" if registro.abrio_90 else "No"
                messages.success(
                    request,
                    f"Días de apertura de {registro.periodo:%m/%Y}: «{valor}».",
                )
        return redirect(reverse("centrodeinfancia_detalle", kwargs={"pk": centro.pk}))
