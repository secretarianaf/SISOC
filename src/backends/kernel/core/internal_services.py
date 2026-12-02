"""Transporte de contratos internos; adaptadores locales para settings_all.

Los handlers pertenecen al dueño y aplican sus autorizaciones. El registro no
es una fuente de identidad ni un sustituto de los controles del servicio.
"""

import logging
from dataclasses import dataclass

import requests

from core.backend_proxy import backend_de_app, outbound_headers, reenviar_a_backend

logger = logging.getLogger(__name__)
_local_handlers = {}


@dataclass(frozen=True)
class RespuestaInterna:
    status: int
    data: object


def registrar_servicio_interno(path, handler):
    """Registra una implementación del dueño para composición local."""
    anterior = _local_handlers.get(path)
    if anterior is not None and anterior is not handler:
        raise ValueError(f"Ya existe un servicio interno para {path}.")
    _local_handlers[path] = handler


def pedir_json_interno(  # pylint: disable=too-many-arguments
    request,
    app_label,
    path,
    *,
    method="GET",
    data=None,
    params=None,
    csrf_token=None,
    timeout=4,
):
    """Una llamada acotada, sin reintentar mutaciones ni aceptar URLs del cliente.

    ``csrf_token``: para un POST que el core ya validó desde un formulario HTML,
    cuyo token viaja en el cuerpo y no en ``X-CSRFToken``; el dueño lo valida igual.
    """
    if params is not None and method != "GET":
        raise ValueError("Los parámetros de consulta solo se admiten para GET.")
    backend = backend_de_app(app_label)
    if backend is None:
        handler = _local_handlers.get(path)
        if handler is None:
            return RespuestaInterna(503, None)
        # No suprimir errores de programación en un adaptador local.
        return handler(request, params if params is not None else data)
    headers = outbound_headers(request)
    headers["content-type"] = "application/json"
    if csrf_token:
        headers["x-csrftoken"] = csrf_token
    try:
        opciones = {"params": params} if params is not None else {}
        with requests.request(
            method,
            backend["origin"].rstrip("/") + path,
            headers=headers,
            json=data if method != "GET" else None,
            timeout=timeout,
            allow_redirects=False,
            **opciones,
        ) as response:
            try:
                payload = response.json()
            except ValueError:
                return RespuestaInterna(503, None)
            return RespuestaInterna(response.status_code, payload)
    except requests.RequestException:
        logger.warning("Servicio interno no disponible: %s %s", method, path)
        return RespuestaInterna(503, None)


def reenviar_operacion_usuario(request, *, user_id=None, body=None):
    """HTML/POST completo al dueño; la identidad del objeto sale de la ruta."""
    from urllib.parse import urlencode  # pylint: disable=import-outside-toplevel
    from django.http import HttpResponse  # pylint: disable=import-outside-toplevel

    path = "/interno/usuarios/operacion/"
    backend = backend_de_app("pwa")
    if backend is not None:
        query = urlencode({"user_id": user_id}) if user_id is not None else ""
        return reenviar_a_backend(
            request,
            backend,
            path=path.lstrip("/"),
            query_string=query,
            body=body,
            uncertain_on_failure=request.method == "POST",
        )
    handler = _local_handlers.get(path)
    if handler is None:
        return HttpResponse("Espacios comunitarios no está disponible.", status=503)
    return handler(request, {"user_id": user_id})
