"""Cantidad de personas con identidad reservada en la nómina (issue #2917)."""

from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.http import Http404, JsonResponse

from comedores.forms.convenio_pnud_form import IdentidadReservadaForm
from comedores.models import ComedorDatosConvenioPnud
from comedores.services.comedor_service import ComedorService
from comedores.utils import usa_identidad_reservada
from core.decorators import _has_any_permissions

# El mismo permiso que pide la edición de Datos del Convenio.
EDITAR_IDENTIDAD_RESERVADA = ["comedores.change_comedor"]


def get_identidad_reservada_para_nomina(comedor, user):
    """#2917: dato que muestra la nómina, o None si no aplica al programa."""
    if not usa_identidad_reservada(comedor):
        return None
    cantidad = (
        ComedorDatosConvenioPnud.objects.filter(comedor=comedor)
        .values_list("personas_identidad_reservada", flat=True)
        .first()
    )
    return {
        "cantidad": cantidad or 0,
        "puede_editar": _has_any_permissions(user, EDITAR_IDENTIDAD_RESERVADA),
    }


@login_required
def nomina_identidad_reservada(request, pk):
    """Guarda la cantidad de personas con identidad reservada vía AJAX (POST)."""
    if request.method != "POST":
        return JsonResponse(
            {"success": False, "message": "Método no permitido."}, status=405
        )

    comedor = ComedorService.get_scoped_comedor_or_404(pk, request.user)
    if not usa_identidad_reservada(comedor):
        raise Http404("El dato solo aplica a Línea Secos y Línea Tradicional.")

    with transaction.atomic():
        ComedorDatosConvenioPnud.objects.get_or_create(comedor=comedor)
        datos = ComedorDatosConvenioPnud.objects.select_for_update().get(
            comedor=comedor
        )
        form = IdentidadReservadaForm(request.POST, instance=datos)
        if not form.is_valid():
            mensaje = form.errors["personas_identidad_reservada"][0]
            return JsonResponse({"success": False, "message": mensaje}, status=400)
        # Solo esta columna: el resto del convenio se edita en su pantalla.
        datos.save(update_fields=["personas_identidad_reservada"])
    return JsonResponse({"success": True})
