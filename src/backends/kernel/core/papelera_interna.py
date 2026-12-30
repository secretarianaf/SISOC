"""Contrato interno de la Papelera: lo que cada backend le responde al core.

Se monta en ``/interno/papelera/`` de cada backend por vertical
(``config.backend_urls``), sin prefijo en el proxy público: solo el core lo
alcanza (``core.soft_delete.remoto``). El backend vuelve a validar sesión, CSRF
y superusuario, y responde únicamente por los modelos de sus apps.
"""

import json

from django.core.exceptions import ValidationError
from django.http import Http404, JsonResponse
from django.urls import path
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.cache import never_cache

from core.soft_delete.registry import iter_modelos_propios
from core.trash_views import (
    TrashListView,
    _instancia_o_404,
    _resolve_model_or_404,
    datos_preview,
    listado_propio,
    restaurar_propio,
)


@method_decorator(never_cache, name="dispatch")
class _PapeleraInternaView(View):
    """Solo superusuarios, como la Papelera del core; siempre responde JSON."""

    def dispatch(self, request, *args, **kwargs):
        if not request.user.is_authenticated:
            return JsonResponse({"detail": "Autenticación requerida."}, status=401)
        if not request.user.is_superuser:
            return JsonResponse({"detail": "Acceso denegado."}, status=403)
        try:
            return super().dispatch(request, *args, **kwargs)
        except Http404 as exc:
            return JsonResponse({"detail": str(exc)}, status=404)


class PapeleraInternaListadoView(_PapeleraInternaView):
    """Modelos y registros eliminados de este backend, con los filtros del core."""

    http_method_names = ["get", "head"]

    def get(self, request):
        return JsonResponse(listado_propio(request, TrashListView.paginate_by))


class PapeleraInternaRegistroView(_PapeleraInternaView):
    """Vista previa (``GET``) y restauración en cascada (``POST``) de un registro."""

    http_method_names = ["get", "head", "post"]

    @staticmethod
    def _modelo(app_label, model_name):
        return _resolve_model_or_404(
            app_label, model_name, models=iter_modelos_propios()
        )

    def get(self, request, app_label, model_name, pk):
        instancia = _instancia_o_404(self._modelo(app_label, model_name), pk)
        return JsonResponse(datos_preview(instancia))

    def post(self, request, app_label, model_name, pk):
        modelo = self._modelo(app_label, model_name)
        try:
            datos = json.loads(request.body or b"{}")
        except ValueError:
            datos = None
        if not isinstance(datos, dict) or str(datos.get("confirmed")) != "1":
            return JsonResponse(
                {"error": "La restauración requiere confirmación."}, status=400
            )
        try:
            return JsonResponse(restaurar_propio(request, modelo, pk))
        except ValidationError as exc:
            return JsonResponse({"error": exc.messages[0]}, status=400)


urlpatterns = [
    path("", PapeleraInternaListadoView.as_view()),
    path(
        "<str:app_label>/<str:model_name>/<trash_id:pk>/",
        PapeleraInternaRegistroView.as_view(),
    ),
]
