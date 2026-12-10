"""Endpoints de "Pegar una lista" (Equipo de Datos)."""

import json

from django.core.exceptions import ValidationError
from django.http import HttpResponseBadRequest, JsonResponse
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.cache import never_cache

from dashboard.services.pegado import (
    MAX_CDIS,
    resolver_cdis,
    resolver_personas,
    valores_validos,
)
from dashboard.views_asignaciones import EquipoDatosMixin


def _valores_del_pedido(request):
    try:
        return json.loads(request.body or b"").get("valores")
    except (ValueError, AttributeError):
        return None


@method_decorator(never_cache, name="dispatch")
class ResolverUsuariosDatosView(EquipoDatosMixin, View):
    """POST {"valores": [...]} → personas encontradas, no encontradas y ambiguas."""

    http_method_names = ["post"]

    def post(self, request):
        valores = _valores_del_pedido(request)
        if not valores_validos(valores):
            return HttpResponseBadRequest(
                "Hasta 500 valores de hasta 254 caracteres cada uno."
            )
        return JsonResponse(resolver_personas(valores))


@method_decorator(never_cache, name="dispatch")
class ResolverCDIsDatosView(EquipoDatosMixin, View):
    """POST {"valores": [...]} (números de CDI o nombres) → CDI encontrados, no encontrados y ambiguos."""

    http_method_names = ["post"]

    def post(self, request):
        valores = _valores_del_pedido(request)
        if not valores_validos(valores, maximo=MAX_CDIS, largo=100):
            return HttpResponseBadRequest(
                "Hasta 100 valores de hasta 100 caracteres cada uno."
            )
        try:
            return JsonResponse(resolver_cdis(request, valores))
        except ValidationError as exc:
            return JsonResponse({"error": " ".join(exc.messages)}, status=502)
