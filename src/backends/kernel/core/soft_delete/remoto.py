"""Papelera de los backends por vertical, vista desde el core.

Cada proceso desplegado instala solo sus apps (``config/backends.json``): el
core no tiene los modelos de los verticales. Les pide sus borrados por el
contrato interno ``/interno/papelera/`` (``core.papelera_interna``), con la
sesión del usuario; el dueño vuelve a exigir superusuario.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime

from django.conf import settings
from django.middleware.csrf import get_token

from core.soft_delete.identifiers import TrashIdConverter
from core.backend_proxy import READ_TIMEOUT_SECONDS, backend_de_app
from core.internal_services import RespuestaInterna, pedir_json_interno

RUTA_LISTADO = "/interno/papelera/"
CAMPOS_FILA = ("pk", "label", "app_label", "model_name", "model_label", "deleted_at")


@dataclass
class PapeleraRemota:
    """Lo que informaron los backends para un mismo pedido de listado."""

    # (clave ``app_label.Modelo``, etiqueta del selector, plural del modelo)
    modelos: list = field(default_factory=list)
    filas: list = field(default_factory=list)
    total: int = 0
    consultados: int = 0
    no_disponibles: list = field(default_factory=list)


def es_remoto(app_label):
    """El modelo vive en un backend que no corre en este proceso."""
    return backend_de_app(app_label) is not None


def _apps_por_backend():
    from config.backends import (  # pylint: disable=import-outside-toplevel
        load_backends_registry,
    )

    registro = load_backends_registry()
    return {
        nombre: registro[nombre]["apps"]
        for nombre in getattr(settings, "SISOC_BACKENDS", {})
        if registro.get(nombre, {}).get("apps")
    }


def _leer_listado(data, apps_propias):
    """Valida la forma del listado de un backend; ``None`` si no es confiable."""
    if not isinstance(data, dict):
        return None
    modelos, filas, total = data.get("modelos"), data.get("filas"), data.get("total")
    if (
        not isinstance(modelos, list)
        or not isinstance(filas, list)
        or not isinstance(total, int)
        or isinstance(total, bool)
        or total < 0
    ):
        return None
    try:
        modelos = [(str(m["key"]), str(m["label"]), str(m["plural"])) for m in modelos]
        if any(clave.split(".", 1)[0] not in apps_propias for clave, _, _ in modelos):
            return None
        leidas = []
        for fila in filas:
            if fila["app_label"] not in apps_propias:
                return None
            leida = {campo: fila[campo] for campo in CAMPOS_FILA}
            leida["pk"] = TrashIdConverter().to_python(str(leida["pk"]))
            leida["deleted_at"] = datetime.fromisoformat(fila["deleted_at"])
            leida["deleted_by"] = fila.get("deleted_by")
            leidas.append(leida)
    except (AttributeError, KeyError, TypeError, ValueError):
        return None
    return modelos, leidas, total


def consultar_backends(request, params):
    """Pide el mismo listado a cada backend; los que fallan quedan informados."""
    resultado = PapeleraRemota()
    apps_por_backend = _apps_por_backend()
    if not apps_por_backend:
        return resultado

    def pedir(apps_propias):
        return pedir_json_interno(request, apps_propias[0], RUTA_LISTADO, params=params)

    if len(apps_por_backend) == 1:
        respuestas = [pedir(apps) for apps in apps_por_backend.values()]
    else:
        # En paralelo: un backend caído no suma su timeout al de los demás.
        with ThreadPoolExecutor(max_workers=len(apps_por_backend)) as hilos:
            respuestas = list(hilos.map(pedir, apps_por_backend.values()))

    resultado.consultados = len(apps_por_backend)
    for (nombre, apps_propias), respuesta in zip(apps_por_backend.items(), respuestas):
        listado = (
            _leer_listado(respuesta.data, apps_propias)
            if respuesta.status == 200
            else None
        )
        if listado is None:
            resultado.no_disponibles.append(nombre)
            continue
        modelos, filas, total = listado
        resultado.modelos.extend(modelos)
        resultado.filas.extend(filas)
        resultado.total += total
    return resultado


def _ruta_registro(app_label, model_name, pk):
    # ``app_label`` ya coincidió con una app de backends.json (``es_remoto``).
    if not str(model_name).isidentifier():
        return None
    try:
        clave = TrashIdConverter().to_python(str(pk))
    except ValueError:
        return None
    return f"{RUTA_LISTADO}{app_label}/{model_name}/{clave}/"


def pedir_preview(request, app_label, model_name, pk):
    """Vista previa de restauración calculada por el backend dueño."""
    ruta = _ruta_registro(app_label, model_name, pk)
    if ruta is None:
        return RespuestaInterna(404, None)
    return pedir_json_interno(request, app_label, ruta)


def pedir_restauracion(request, app_label, model_name, pk):
    """Restauración en cascada en el backend dueño; nunca se reintenta."""
    ruta = _ruta_registro(app_label, model_name, pk)
    if ruta is None:
        return RespuestaInterna(404, None)
    return pedir_json_interno(
        request,
        app_label,
        ruta,
        method="POST",
        data={"confirmed": "1"},
        csrf_token=get_token(request),
        timeout=READ_TIMEOUT_SECONDS,
    )
