"""API JSON pública de la Encuesta de satisfacción de CDI (sin login).

Mismo transporte que la DDJJ pública de PAS (``pas.web_ddjj``): rutas fuera de
``/api/web/`` (que exige sesión), cookie CSRF al abrir y respuestas privadas
sin caché. Las reglas viven en ``services_encuesta_satisfaccion``; estas vistas
solo leen el request y arman el JSON. Cada error devuelve un código que el
formulario traduce al texto aprobado de la sección 7.8 de la especificación.
"""

import json

from django.http import JsonResponse
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils.cache import patch_cache_control
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import ensure_csrf_cookie

from centrodeinfancia import services_encuesta_satisfaccion as servicio
from centrodeinfancia.encuesta_satisfaccion_schema import VERSION_INSTRUMENTO

# Textos aprobados de la sección 7.8 que muestra Django, sin el formulario React.
NO_DISPONIBLE = (
    "La encuesta no está disponible en este momento. Por favor, intente más "
    "tarde. Disculpe las molestias."
)  # T-15
ENLACE_INVALIDO = (
    "Este enlace no es válido o ya no está disponible. Por favor, escanee el "
    "código QR que está en el centro o pida el enlace al personal del centro."
)  # T-16


def _mensaje(request, texto, status):
    response = render(
        request,
        "centrodeinfancia/encuesta_satisfaccion_mensaje.html",
        {"texto": texto},
        status=status,
    )
    patch_cache_control(response, private=True, no_store=True)
    return response


class EncuestaPaginaView(View):
    """Página pública de la encuesta. Con React activo la reemplaza el formulario
    (``web_preview_encuesta_satisfaccion``); sin React, la encuesta no está
    disponible (T-15)."""

    http_method_names = ["get", "head"]

    def get(self, request, *args, **kwargs):
        # 200: es una página para personas, no un error del servidor.
        return _mensaje(request, NO_DISPONIBLE, 200)


class EncuestaCortaView(View):
    """URL acortada (``/encuesta-cdi/``): lleva a la encuesta con canal URL (RF-02)."""

    http_method_names = ["get", "head"]

    def get(self, request, *args, **kwargs):
        return redirect(f"{reverse('cdi_encuesta_satisfaccion')}?canal=url")


class EncuestaEnlaceInvalidoView(View):
    """Un enlace o QR mal escrito dentro de la encuesta (T-16)."""

    http_method_names = ["get", "head"]

    def get(self, request, *args, **kwargs):
        return _mensaje(request, ENLACE_INVALIDO, 404)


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
