import json
import logging
from django.views import View
from django.shortcuts import get_object_or_404
from django.http import JsonResponse
from django.core.exceptions import ValidationError
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from django.db import transaction

from celiaquia.models import Expediente, ExpedienteCiudadano
from celiaquia.services.importacion_service import validar_cuil_importacion
from core.models import Localidad, Nacionalidad, Sexo
from celiaquia.permissions import error_edicion_datos_legajo

logger = logging.getLogger("django")


def _get_nacionalidad_argentina():
    return Nacionalidad.objects.filter(nacionalidad__iexact="Argentina").first()


@method_decorator(csrf_protect, name="dispatch")
class EditarLegajoView(View):
    def get(self, request, pk, legajo_id):
        """Obtener datos actuales del legajo para el modal"""
        user = request.user

        expediente = get_object_or_404(Expediente, pk=pk)
        legajo = get_object_or_404(
            ExpedienteCiudadano, pk=legajo_id, expediente=expediente
        )

        error = error_edicion_datos_legajo(user, expediente, legajo)
        if error:
            return JsonResponse({"success": False, "error": error}, status=403)

        ciudadano = legajo.ciudadano
        nacionalidad_argentina = _get_nacionalidad_argentina()
        localidad = ciudadano.localidad

        data = {
            "success": True,
            "legajo": {
                "id": legajo.pk,
                "apellido": ciudadano.apellido or "",
                "nombre": ciudadano.nombre or "",
                "documento": ciudadano.documento or "",
                "fecha_nacimiento": (
                    ciudadano.fecha_nacimiento.strftime("%Y-%m-%d")
                    if ciudadano.fecha_nacimiento
                    else ""
                ),
                "sexo": ciudadano.sexo_id if ciudadano.sexo else "",
                # En este modal legacy mantenemos el fallback visual a Argentina
                # cuando el legajo no tiene nacionalidad persistida, para preservar
                # compatibilidad con el flujo manual actual de edición.
                "nacionalidad": getattr(ciudadano, "nacionalidad_id", "")
                or getattr(nacionalidad_argentina, "pk", "")
                or "",
                "telefono": ciudadano.telefono or "",
                "email": ciudadano.email or "",
                "calle": ciudadano.calle or "",
                "altura": ciudadano.altura or "",
                "codigo_postal": ciudadano.codigo_postal or "",
                "municipio": (
                    ciudadano.municipio_id
                    if ciudadano.municipio
                    else getattr(localidad, "municipio_id", "")
                )
                or "",
                "localidad": ciudadano.localidad_id if ciudadano.localidad else "",
            },
        }

        return JsonResponse(data)

    def post(self, request, pk, legajo_id):
        """Actualizar datos del legajo"""
        user = request.user

        expediente = get_object_or_404(Expediente, pk=pk)
        legajo = get_object_or_404(
            ExpedienteCiudadano, pk=legajo_id, expediente=expediente
        )

        error = error_edicion_datos_legajo(user, expediente, legajo)
        if error:
            return JsonResponse({"success": False, "error": error}, status=403)

        try:
            with transaction.atomic():
                ciudadano = legajo.ciudadano

                # Actualizar campos básicos
                ciudadano.apellido = request.POST.get("apellido", "").strip()
                ciudadano.nombre = request.POST.get("nombre", "").strip()
                ciudadano.documento = request.POST.get("documento", "").strip()

                # Validar campos obligatorios
                if (
                    not ciudadano.apellido
                    or not ciudadano.nombre
                    or not ciudadano.documento
                ):
                    raise ValidationError(
                        "Apellido, nombre y documento son obligatorios."
                    )

                validar_cuil_importacion(ciudadano.documento, "CUIL")

                # Fecha de nacimiento (obligatorio)
                fecha_str = request.POST.get("fecha_nacimiento", "").strip()
                if not fecha_str:
                    raise ValidationError("Fecha de nacimiento es obligatoria.")
                from datetime import datetime

                try:
                    ciudadano.fecha_nacimiento = datetime.strptime(
                        fecha_str, "%Y-%m-%d"
                    ).date()
                except ValueError:
                    raise ValidationError("Formato de fecha inválido.")

                # Sexo (obligatorio)
                sexo_id = request.POST.get("sexo", "").strip()
                if not sexo_id:
                    raise ValidationError("Sexo es obligatorio.")
                try:
                    ciudadano.sexo = Sexo.objects.get(pk=sexo_id)
                except Sexo.DoesNotExist:
                    raise ValidationError("Sexo inválido.")
                # Nacionalidad (obligatoria y editable)
                nacionalidad_id = request.POST.get("nacionalidad", "").strip()
                if not nacionalidad_id:
                    raise ValidationError("Nacionalidad es obligatoria.")
                try:
                    ciudadano.nacionalidad = Nacionalidad.objects.get(
                        pk=nacionalidad_id
                    )
                except Nacionalidad.DoesNotExist:
                    raise ValidationError("Nacionalidad inválida.")

                # Teléfono (opcional)
                telefono = request.POST.get("telefono", "").strip()
                ciudadano.telefono = telefono or None

                # Email (opcional)
                email = request.POST.get("email", "").strip()
                ciudadano.email = email or None

                # Calle (opcional)
                calle = request.POST.get("calle", "").strip()
                ciudadano.calle = calle or None

                # Altura (opcional)
                altura = request.POST.get("altura", "").strip()
                ciudadano.altura = altura or None

                # Código postal (opcional)
                codigo_postal = request.POST.get("codigo_postal", "").strip()
                ciudadano.codigo_postal = codigo_postal or None

                # Municipio y Localidad (obligatorio)
                localidad_id = request.POST.get("localidad", "").strip()
                if not localidad_id:
                    raise ValidationError("Municipio y Localidad son obligatorios.")

                try:
                    localidad = Localidad.objects.select_related("municipio").get(
                        pk=localidad_id
                    )
                    ciudadano.localidad = localidad
                    ciudadano.municipio = localidad.municipio
                except Localidad.DoesNotExist:
                    raise ValidationError("Municipio o Localidad inválido.")

                # Guardar cambios
                ciudadano.save()

                logger.info(
                    "Legajo %s editado por usuario %s - Ciudadano: %s %s (CUIL: %s)",
                    legajo.pk,
                    user.username,
                    ciudadano.nombre,
                    ciudadano.apellido,
                    ciudadano.documento,
                )

                return JsonResponse(
                    {
                        "success": True,
                        "message": f"Datos de {ciudadano.nombre} {ciudadano.apellido} actualizados correctamente.",
                    }
                )

        except ValidationError as e:
            msgs = getattr(e, "messages", None)
            error_msg = " ".join(str(m) for m in msgs) if msgs else str(e)
            return JsonResponse(
                {"success": False, "error": error_msg},
                status=400,
            )
        except Exception as e:
            logger.error("Error editando legajo %s: %s", legajo.pk, e, exc_info=True)
            return JsonResponse(
                {"success": False, "error": "Error interno al actualizar los datos."},
                status=500,
            )
