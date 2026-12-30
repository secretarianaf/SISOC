import hashlib
import json
import logging
import math
import os
from urllib.parse import quote

from django.conf import settings
from django.core.cache import cache
from django.db import router, transaction
from django.db.models import Count, Q
from django.db.models.deletion import Collector
from django.http import Http404
from django.urls import reverse
from django.utils import timezone

from users.territorial_scope import (
    get_effective_scopes,
    get_geography_scope_map,
    is_territorial_user,
)

from core.services.geolocation import locate_address

from .models import Dispositivo
from .validators import DOCUMENTACION_UPLOAD_FIELDS


def get_dispositivos_queryset():
    return Dispositivo.objects.select_related(
        "provincia", "municipio", "localidad"
    ).order_by(
        "-created_at",
        "nombre_institucion",
    )


def apply_dispositivos_scope(queryset, user):
    """Acota el queryset de dispositivos al alcance territorial del usuario.

    - Sin usuario autenticado: queryset vacío.
    - Superusuario o usuario sin alcance provincial: sin restricción.
    - Usuario provincial: provincia y, si corresponde, municipio.

    El modelo ``Dispositivo`` no tiene localidad, por lo que un alcance a nivel
    localidad se respeta hasta su municipio (la granularidad más fina posible).
    Un usuario provincial sin alcances configurados no ve ningún registro.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return queryset.none()
    if getattr(user, "is_superuser", False):
        return queryset
    if not is_territorial_user(user):
        return queryset

    scopes = get_effective_scopes(user)
    if not scopes:
        return queryset.none()

    scope_q = Q()
    for scope in scopes:
        condiciones = {"provincia_id": scope.provincia_id}
        if scope.municipio_id:
            condiciones["municipio_id"] = scope.municipio_id
        scope_q |= Q(**condiciones)
    return queryset.filter(scope_q).distinct()


def get_dispositivos_geography_scope(user):
    """Mapa ``provincia_id -> set(municipio_id) | None`` para acotar el formulario.

    Devuelve ``None`` si el usuario no tiene restricción territorial.
    """
    return get_geography_scope_map(user)


def save_dispositivo_from_form(form, *, instance=None):
    dispositivo = form.save(commit=False)
    if instance is not None:
        dispositivo.pk = instance.pk
    dispositivo.save()
    return dispositivo


def validar_proteccion_dispositivos(instancias, using):
    """Conserva las restricciones PROTECT sin ejecutar el borrado físico."""
    Collector(using=using).collect(instancias)


def delete_dispositivo(instance, *, user=None):
    validar_proteccion_dispositivos(
        [instance], router.db_for_write(type(instance), instance=instance)
    )
    instance.delete(user=user)


# --- Baja lógica (RN-18, HU-D08) y bloqueo por operativos (RN-06) -------------

# Relación inversa de ``datacalle.Relevamiento.dispositivo``. Se usa por nombre
# para no importar el modelo de DataCalle desde Dispositivos.
_OPERATIVOS = "relevamientos_datacalle"
# Solo cuentan los operativos vigentes: los que están en la papelera no se ven
# en ninguna bandeja y, si se restauran, siguen mostrando su dispositivo.
_OPERATIVOS_VIGENTES = Q(relevamientos_datacalle__deleted_at__isnull=True)

MENSAJE_BAJA = (
    "{nombre} dado de baja. Lo podés reactivar desde el listado o desde su legajo"
)
MENSAJE_YA_BAJA = "{nombre} ya estaba dado de baja."
MENSAJE_REACTIVADO = "{nombre} reactivado: ya se puede elegir para operativos nuevos"
MENSAJE_YA_ACTIVO = "{nombre} ya estaba activo."


class BajaBloqueadaError(Exception):
    """El dispositivo tiene operativos de DataCalle y no se puede dar de baja."""

    def __init__(self, motivo):
        super().__init__(motivo)
        self.motivo = motivo


def annotate_operativos_datacalle(queryset):
    """Suma ``operativos_datacalle``: operativos vigentes de cada dispositivo."""
    return queryset.annotate(
        operativos_datacalle=Count(_OPERATIVOS, filter=_OPERATIVOS_VIGENTES)
    )


def contar_operativos_datacalle(dispositivo):
    anotado = getattr(dispositivo, "operativos_datacalle", None)
    if anotado is not None:
        return anotado
    return getattr(dispositivo, _OPERATIVOS).count()


def motivo_baja_bloqueada(cantidad):
    """Texto del Tooltip y del Alert de Baja bloqueada, o ``None`` si no aplica."""
    if not cantidad:
        return None
    if cantidad == 1:
        return (
            "No se puede dar de baja porque tiene 1 operativo de DataCalle. "
            "Se conserva activo para no perder la trazabilidad de ese relevamiento."
        )
    return (
        f"No se puede dar de baja porque tiene {cantidad} operativos de DataCalle. "
        "Se conserva activo para no perder la trazabilidad de esos relevamientos."
    )


def estado_de_baja(dispositivo):
    """``puede_dar_de_baja`` y ``motivo_baja_bloqueada`` para las proyecciones."""
    if dispositivo.estado == Dispositivo.Estado.BAJA:
        return {"puede_dar_de_baja": False, "motivo_baja_bloqueada": None}
    motivo = motivo_baja_bloqueada(contar_operativos_datacalle(dispositivo))
    return {"puede_dar_de_baja": motivo is None, "motivo_baja_bloqueada": motivo}


def dar_de_baja_dispositivo(dispositivo):
    """Pasa el dispositivo a Baja. Idempotente: devuelve ``(dispositivo, cambiado)``.

    Bloquea la fila para que dos bajas simultáneas no pisen ``fecha_baja`` y
    lanza ``BajaBloqueadaError`` si tiene operativos de DataCalle vigentes.
    """
    with transaction.atomic():
        actual = Dispositivo.objects.select_for_update().get(pk=dispositivo.pk)
        if actual.estado == Dispositivo.Estado.BAJA:
            cambiado = False
        else:
            motivo = motivo_baja_bloqueada(
                getattr(actual, _OPERATIVOS).filter(deleted_at__isnull=True).count()
            )
            if motivo:
                raise BajaBloqueadaError(motivo)
            actual.estado = Dispositivo.Estado.BAJA
            actual.fecha_baja = timezone.now()
            actual.save(update_fields=["estado", "fecha_baja", "updated_at"])
            cambiado = True
    dispositivo.estado, dispositivo.fecha_baja = actual.estado, actual.fecha_baja
    return dispositivo, cambiado


def reactivar_dispositivo(dispositivo):
    """Vuelve el dispositivo a Activo. Idempotente: ``(dispositivo, cambiado)``."""
    with transaction.atomic():
        actual = Dispositivo.objects.select_for_update().get(pk=dispositivo.pk)
        cambiado = actual.estado != Dispositivo.Estado.ACTIVO
        if cambiado:
            actual.estado = Dispositivo.Estado.ACTIVO
            actual.fecha_baja = None
            actual.save(update_fields=["estado", "fecha_baja", "updated_at"])
    dispositivo.estado, dispositivo.fecha_baja = actual.estado, actual.fecha_baja
    return dispositivo, cambiado


def cambiar_estado_dispositivo(dispositivo, accion):
    """Baja (``accion="baja"``) o reactivación: ``(cambiado, mensaje, nivel)``.

    Los mensajes son los Snackbars de la documentación de UX. Lanza
    ``BajaBloqueadaError`` si la baja está bloqueada por RN-06.
    """
    if accion == "baja":
        _, cambiado = dar_de_baja_dispositivo(dispositivo)
        plantilla = MENSAJE_BAJA if cambiado else MENSAJE_YA_BAJA
    else:
        _, cambiado = reactivar_dispositivo(dispositivo)
        plantilla = MENSAJE_REACTIVADO if cambiado else MENSAJE_YA_ACTIVO
    mensaje = plantilla.format(nombre=dispositivo.nombre_institucion)
    return cambiado, mensaje, "success" if cambiado else "info"


def resumen_por_estado(queryset):
    """Conteo por estado para los chips Todos/Activos/Baja (como DataCalle)."""
    conteos = dict(
        queryset.order_by().values_list("estado").annotate(total=Count("id"))
    )
    return {
        "total": sum(conteos.values()),
        "por_estado": [
            {"valor": valor, "etiqueta": etiqueta, "total": conteos.get(valor, 0)}
            for valor, etiqueta in Dispositivo.Estado.choices
        ],
    }


logger = logging.getLogger(__name__)


def _location_signature(device):
    address = [
        device.calle.strip(),
        device.altura.strip(),
        device.municipio_id,
        device.municipio.nombre,
        device.provincia_id,
        device.provincia.nombre,
    ]
    if device.localidad_id:
        address.extend([device.localidad_id, device.localidad.nombre])
    return hashlib.sha256(json.dumps(address, ensure_ascii=False).encode()).hexdigest()


# Resultados definitivos para una dirección: solo cambian si se edita la dirección.
# ``unavailable`` es transitorio y nunca se persiste.
_PERSISTED_STATUSES = ("located", "ambiguous", "not_found")
# Etiquetas de los chips de Georef (RN-04). ``unavailable`` solo lo devuelve la
# consulta en vivo (503); sin resultado guardado el estado es ``pending``.
UBICACION_ETIQUETAS = {
    "located": "Ubicado",
    "ambiguous": "Dirección ambigua",
    "not_found": "Sin coincidencia",
    "unavailable": "Servicio no disponible",
}
NO_UBICADOS = ("ambiguous", "not_found")


def estado_de_ubicacion(device):
    """``{status, label}`` de lo guardado, sin consultar Georef."""
    saved = get_saved_dispositivo_location(device)
    status = saved["status"] if saved else "pending"
    return {"status": status, "label": UBICACION_ETIQUETAS.get(status)}


def get_saved_dispositivo_location(device):
    """Reutiliza el resultado guardado solo si corresponde a la dirección actual."""
    if device.latitud is not None and device.longitud is not None:
        return {
            "status": "located",
            "lat": float(device.latitud),
            "lon": float(device.longitud),
        }
    saved = device.ubicacion_georef
    result = saved.get("result") if isinstance(saved, dict) else None
    if (
        not isinstance(result, dict)
        or saved.get("signature") != _location_signature(device)
        or result.get("status") not in _PERSISTED_STATUSES
    ):
        return None
    if result["status"] != "located":
        return {"status": result["status"]}
    try:
        lat, lon = float(result["lat"]), float(result["lon"])
    except (KeyError, ValueError, TypeError):
        return None
    if not (
        math.isfinite(lat)
        and math.isfinite(lon)
        and -90 <= lat <= 90
        and -180 <= lon <= 180
    ):
        return None
    return {"status": "located", "lat": lat, "lon": lon}


def _save_dispositivo_location(device, signature, result):
    if result["status"] not in _PERSISTED_STATUSES or device.pk is None:
        return
    saved = {"signature": signature, "result": result}
    updated = Dispositivo.objects.filter(
        pk=device.pk,
        calle=device.calle,
        altura=device.altura,
        municipio_id=device.municipio_id,
        provincia_id=device.provincia_id,
        localidad_id=device.localidad_id,
        latitud__isnull=True,
        longitud__isnull=True,
    ).update(ubicacion_georef=saved)
    if updated:
        device.ubicacion_georef = saved


def geolocate_dispositivo(device):
    """Reutiliza resultados persistidos; consulta Georef si cambió la dirección."""
    result = get_saved_dispositivo_location(device)
    if result is not None:
        return result
    if not device.calle.strip() or not device.altura.strip():
        return {"status": "not_found"}
    address = f"{device.calle} {device.altura}"
    signature = _location_signature(device)
    key = "dispositivos:georef:v2:" + signature
    result = cache.get(key)
    if result is not None:
        _save_dispositivo_location(device, signature, result)
        return result
    endpoint = getattr(
        settings,
        "DISPOSITIVOS_GEOREF_URL",
        "https://apis.datos.gob.ar/georef/api/direcciones",
    )
    result = locate_address(
        address=address,
        province=device.provincia.nombre,
        locality=device.localidad.nombre if device.localidad_id else "",
        municipality=device.municipio.nombre,
        endpoint=endpoint,
    )
    if result["status"] == "unavailable":
        logger.warning("Georef no disponible para dispositivo %s", device.pk)
        return result
    _save_dispositivo_location(device, signature, result)
    cache.set(key, result, timeout=86400 * (30 if result["status"] == "located" else 1))
    return result


def get_dispositivo_map_query(device):
    """Prioriza coordenadas explícitas, luego domicilio, sin consultar servicios."""
    if device.latitud is not None and device.longitud is not None:
        query = f"{device.latitud},{device.longitud}"
    else:
        query = ", ".join(
            filter(
                None,
                [
                    f"{device.calle} {device.altura}".strip(),
                    str(device.localidad) if device.localidad_id else "",
                    str(device.municipio),
                    str(device.provincia),
                    "Argentina",
                ],
            )
        )
    return quote(query)


# Types the browser may render inline; anything else is downloaded (#3068).
DOCUMENTACION_TIPOS_EN_LINEA = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
}


def url_documentacion(dispositivo, campo):
    """Authorized route of one document slot; never the public ``/media/`` URL."""
    return reverse("dispositivos_documentacion", args=[dispositivo.pk, campo])


def abrir_documentacion(dispositivo, campo):
    """Open a saved document as ``(file, name, content_type, inline)``.

    Raises ``Http404`` for a field that is not a document slot, an empty slot
    or a file missing from storage.
    """
    if campo not in DOCUMENTACION_UPLOAD_FIELDS:
        raise Http404
    archivo = getattr(dispositivo, campo)
    if not archivo:
        raise Http404
    try:
        abierto = archivo.open("rb")
    except (OSError, ValueError) as exc:
        raise Http404 from exc
    nombre = os.path.basename(archivo.name)
    content_type = DOCUMENTACION_TIPOS_EN_LINEA.get(os.path.splitext(nombre)[1].lower())
    if content_type is None:
        return abierto, nombre, "application/octet-stream", False
    return abierto, nombre, content_type, True
