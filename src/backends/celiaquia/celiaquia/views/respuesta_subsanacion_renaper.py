import logging
from django.shortcuts import get_object_or_404
from django.views import View
from django.http import JsonResponse
from django.core.exceptions import PermissionDenied, ValidationError
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect

from celiaquia.models import ExpedienteCiudadano
from celiaquia.services.subsanacion_service import SubsanacionService
from iam.services import user_has_permission_code

logger = logging.getLogger("django")
ROLE_PROVINCIA_CELIAQUIA_PERMISSION = "auth.role_provinciaceliaquia"


def _has_permission(user, permission_code: str) -> bool:
    return user_has_permission_code(user, permission_code)


class RespuestaSubsanacionRenaperView(View):
    """Vista para responder a subsanación Renaper"""

    def dispatch(self, request, *args, **kwargs):
        # Verificar permisos - solo provincia
        user = request.user
        if not user.is_authenticated:
            raise PermissionDenied("Autenticación requerida.")

        is_admin = user.is_superuser
        is_prov = _has_permission(user, ROLE_PROVINCIA_CELIAQUIA_PERMISSION)

        if not (is_admin or is_prov):
            raise PermissionDenied("Permiso denegado.")

        return super().dispatch(request, *args, **kwargs)

    @method_decorator(csrf_protect)
    def post(self, request, pk, legajo_id):
        try:
            legajo = get_object_or_404(
                ExpedienteCiudadano, pk=legajo_id, expediente__pk=pk
            )
            comentario = request.POST.get("comentario", "").strip()
            archivo = request.FILES.get("archivo")
            SubsanacionService.responder_renaper(
                legajo,
                comentario=comentario,
                archivo=archivo,
                usuario=request.user,
            )

            return JsonResponse(
                {
                    "success": True,
                    "message": "Respuesta a subsanación enviada correctamente",
                }
            )

        except PermissionDenied as exc:
            logger.warning(
                "celiaquia.respuesta_subsanacion.permission_denied",
                extra={
                    "user_id": getattr(request.user, "id", None),
                    "legajo_id": legajo_id,
                    "expediente_id": pk,
                    "error": str(exc),
                },
            )
            return JsonResponse(
                {"success": False, "error": str(exc)},
                status=403,
            )

        except ValidationError as exc:
            mensajes = getattr(exc, "messages", None) or [str(exc)]
            error = mensajes[0]
            return JsonResponse(
                {"success": False, "error": error},
                status=(
                    200
                    if error == "El legajo no está en estado de subsanación"
                    else 400
                ),
            )

        except Exception as e:
            logger.error(
                "Error al responder subsanación Renaper legajo %s: %s",
                legajo_id,
                str(e),
                exc_info=True,
            )
            return JsonResponse(
                {
                    "success": False,
                    "error": "Se produjo un error inesperado. Por favor, inténtelo nuevamente más tarde.",
                },
                status=500,
            )
