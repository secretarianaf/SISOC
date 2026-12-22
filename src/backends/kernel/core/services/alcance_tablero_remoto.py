"""Alcance de la sesión en un tablero, consultado al núcleo sin parámetros del cliente.

Lo usan los tableros que viven en otro proceso (ver ``TABLEROS_REMOTOS`` en
``dashboard.services.politicas``). Es la versión general del cliente de
Celiaquía (``celiaquia.services.alcance_tablero``): con ``SISOC_CORE_ORIGIN``
pregunta al núcleo por HTTP reenviando solo la cookie de sesión; sin él,
resuelve la vista del núcleo en el mismo proceso. Ante cualquier duda responde
``no_disponible`` (falla cerrado).
"""

import copy
import json
import re
from urllib.parse import urlsplit

import requests
from django.conf import settings
from django.http import Http404
from django.urls import Resolver404, resolve

NOMBRE_RUTA = "dashboard_alcance_tablero"
_CODIGO_VALIDO = re.compile(r"[a-z][a-z0-9_]*")


def ruta_alcance(codigo):
    return f"/interno/tableros/{codigo}/alcance/"


def _origen_valido(origen):
    try:
        url = urlsplit(origen)
        return bool(
            url.scheme in ("http", "https")
            and url.hostname
            and url.username is None
            and url.password is None
            and url.path in ("", "/")
            and not url.query
            and not url.fragment
            and (url.port is None or 0 < url.port < 65536)
        )
    except ValueError:
        return False


def _respuesta_local(request, codigo):
    try:
        coincidencia = resolve(ruta_alcance(codigo))
    except Resolver404:
        return None
    if (
        coincidencia.url_name != NOMBRE_RUTA
        or coincidencia.kwargs.get("codigo") != codigo
    ):
        return None
    # La consulta de alcance es siempre un GET, igual que la remota: el método
    # de la solicitud original no debe cambiar la respuesta del núcleo.
    consulta = copy.copy(request)
    consulta.method = "GET"
    try:
        respuesta = coincidencia.func(consulta, **coincidencia.kwargs)
    except Http404:
        # El registro de URLs puede resolver un stub de un servicio ausente.
        return None
    if respuesta.status_code != 200:
        return None
    try:
        return json.loads(respuesta.content)
    except (TypeError, ValueError):
        return None


def _respuesta_remota(request, origen, codigo):
    if not _origen_valido(origen):
        return None
    cookie = request.COOKIES.get(settings.SESSION_COOKIE_NAME)
    if not cookie:
        return None
    try:
        with requests.Session() as sesion:
            sesion.trust_env = False
            respuesta = sesion.get(
                origen.rstrip("/") + ruta_alcance(codigo),
                cookies={settings.SESSION_COOKIE_NAME: cookie},
                headers={
                    "Host": request.get_host(),
                    "X-Forwarded-Proto": request.scheme,
                    "Accept": "application/json",
                },
                timeout=4,
                allow_redirects=False,
            )
            if respuesta.status_code != 200:
                return None
            return respuesta.json()
    except (requests.RequestException, ValueError):
        return None


def _provincias_validas(provincias):
    if not isinstance(provincias, list) or not provincias:
        return False
    if not all(
        isinstance(p, int) and not isinstance(p, bool) and p > 0 for p in provincias
    ):
        return False
    return len(set(provincias)) == len(provincias)


def alcance_tablero_remoto(request, codigo):
    """Devuelve (estado, provincias) o ("no_disponible", ()) ante cualquier duda.

    Estados: ``inactiva`` (rige la política anterior del tablero), ``nacional``,
    ``provincial`` (con sus provincias), ``denegado`` y ``no_disponible``.
    """
    if not _CODIGO_VALIDO.fullmatch(codigo or ""):
        return "no_disponible", ()
    origen = getattr(settings, "SISOC_CORE_ORIGIN", "")
    datos = (
        _respuesta_remota(request, origen, codigo)
        if origen
        else _respuesta_local(request, codigo)
    )
    if not isinstance(datos, dict):
        return "no_disponible", ()
    estado = datos.get("estado")
    if estado in ("inactiva", "nacional", "denegado") and set(datos) == {"estado"}:
        return estado, ()
    provincias = datos.get("provincias")
    if (
        estado == "provincial"
        and set(datos) == {"estado", "provincias"}
        and _provincias_validas(provincias)
    ):
        return estado, tuple(provincias)
    return "no_disponible", ()
