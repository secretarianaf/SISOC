"""API JSON pública de la Encuesta de satisfacción de CDI (sin login).

Mismo transporte que la DDJJ pública de PAS (``pas.web_ddjj``): rutas fuera de
``/api/web/`` (que exige sesión), cookie CSRF al abrir y respuestas privadas
sin caché. Las reglas viven en ``services_encuesta_satisfaccion``; estas vistas
solo leen el request y arman el JSON. Cada error devuelve un código que el
formulario traduce al texto aprobado de la sección 7.8 de la especificación.
"""

import json

from django.http import JsonResponse
from django.utils.cache import patch_cache_control
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import ensure_csrf_cookie

from centrodeinfancia import services_encuesta_satisfaccion as servicio
from centrodeinfancia.encuesta_satisfaccion_schema import VERSION_INSTRUMENTO


def _json(datos, status=200):
    response = JsonResponse(datos, status=status)
    patch_cache_control(response, private=True, no_store=True)
    return response


def _error(codigo, **extra):
    return _json({"error": codigo, **extra}, status=servicio.ESTADO_HTTP[codigo])


def _entero_positivo(valor):
    try:
        numero = int(valor)
    except (TypeError, ValueError):
        return None
    return numero if numero > 0 else None


@method_decorator(ensure_csrf_cookie, name="dispatch")
class EncuestaIniciarView(View):
    """Abre la encuesta: emite el token y entrega preguntas y provincias.

    ``?canal=qr`` o ``?canal=url`` distinguen el QR de la URL acortada (RF-02).
    """

    http_method_names = ["get"]

    def get(self, request):
        if not servicio.captcha_configurado():
            return _error(servicio.ERROR_NO_DISPONIBLE)
        token, registro = servicio.emitir_token(
            request.GET.get("canal"), servicio.ip_cliente(request)
        )
        return _json(
            {
                "token": token,
                "expira_en": registro.expira_en.isoformat(),
                "version": VERSION_INSTRUMENTO,
                "captcha_site_key": servicio.captcha_site_key(),
                "preguntas": servicio.preguntas_para_formulario(),
                "provincias": servicio.provincias(),
            }
        )


class EncuestaDepartamentosView(View):
    http_method_names = ["get"]

    def get(self, request):
        provincia_id = _entero_positivo(request.GET.get("provincia"))
        if provincia_id is None:
            return _json({"departamentos": []})
        return _json({"departamentos": servicio.departamentos(provincia_id)})


class EncuestaCentrosView(View):
    http_method_names = ["get"]

    def get(self, request):
        departamento_id = _entero_positivo(request.GET.get("departamento"))
        if departamento_id is None:
            return _json({"centros": []})
        return _json({"centros": servicio.centros(departamento_id)})


class EncuestaSalasView(View):
    http_method_names = ["get"]

    def get(self, request):
        centro_id = _entero_positivo(request.GET.get("centro"))
        if (
            centro_id is None
            or not servicio.centros_en_encuesta().filter(pk=centro_id).exists()
        ):
            return _error(servicio.ERROR_CENTRO_NO_DISPONIBLE)
        salas, origen = servicio.salas_del_centro(centro_id)
        return _json(
            {
                "salas": [{"valor": int(s), "etiqueta": s.label} for s in salas],
                "origen": int(origen),
            }
        )


class EncuestaEnviarView(View):
    """Registra la encuesta. Body JSON; CSRF con el header ``X-CSRFToken``."""

    http_method_names = ["post"]

    def post(self, request):
        try:
            datos = json.loads(request.body or b"{}")
        except ValueError:  # incluye UnicodeDecodeError
            datos = {}
        try:
            respuesta = servicio.registrar_envio(
                datos,
                ip=servicio.ip_cliente(request),
                user_agent=request.META.get("HTTP_USER_AGENT", ""),
            )
        except servicio.EnvioRechazado as rechazo:
            extra = {"campos": rechazo.campos} if rechazo.campos else {}
            return _error(rechazo.error, **extra)
        return _json({"comprobante": respuesta.comprobante}, status=201)
