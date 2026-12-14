"""Editor Django heredado de datos personales del legajo."""

import logging

from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_protect

from celiaquia.models import Expediente, ExpedienteCiudadano
from celiaquia.permissions import error_edicion_datos_legajo
from celiaquia.services.legajo_datos import (
    actualizar_datos_legajo,
    datos_editables_legajo,
    nacionalidad_argentina,
)

logger = logging.getLogger("django")


def _get_nacionalidad_argentina():
    """Compatibilidad con el contrato del editor Django heredado."""
    return nacionalidad_argentina()


@method_decorator(csrf_protect, name="dispatch")
class EditarLegajoView(View):
    def get(self, request, pk, legajo_id):
        expediente = get_object_or_404(Expediente, pk=pk)
        legajo = get_object_or_404(
            ExpedienteCiudadano, pk=legajo_id, expediente=expediente
        )
        error = error_edicion_datos_legajo(request.user, expediente, legajo)
        if error:
            return JsonResponse({"success": False, "error": error}, status=403)
        return JsonResponse(
            {
                "success": True,
                "legajo": {
                    "id": legajo.pk,
                    **datos_editables_legajo(legajo, _get_nacionalidad_argentina()),
                },
            }
        )

    def post(self, request, pk, legajo_id):
        expediente = get_object_or_404(Expediente, pk=pk)
        legajo = get_object_or_404(
            ExpedienteCiudadano, pk=legajo_id, expediente=expediente
        )
        error = error_edicion_datos_legajo(request.user, expediente, legajo)
        if error:
            return JsonResponse({"success": False, "error": error}, status=403)
        datos = {
            campo: request.POST.get(campo, "")
            for campo in (
                "apellido",
                "nombre",
                "documento",
                "fecha_nacimiento",
                "sexo",
                "nacionalidad",
                "telefono",
                "email",
                "calle",
                "altura",
                "codigo_postal",
                "municipio",
                "localidad",
            )
        }
        try:
            with transaction.atomic():
                ciudadano = actualizar_datos_legajo(
                    legajo, datos, usuario=request.user
                )
        except ValidationError as exc:
            mensajes = getattr(exc, "messages", None)
            mensaje = " ".join(str(m) for m in mensajes) if mensajes else str(exc)
            return JsonResponse({"success": False, "error": mensaje}, status=400)
        except Exception:
            logger.error("Error interno al actualizar datos del legajo %s.", legajo.pk)
            return JsonResponse(
                {
                    "success": False,
                    "error": "Error interno al actualizar los datos.",
                },
                status=500,
            )
        return JsonResponse(
            {
                "success": True,
                "message": f"Datos de {ciudadano.nombre} {ciudadano.apellido} actualizados correctamente.",
            }
        )
