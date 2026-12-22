import hashlib
import json
import logging
import math
from urllib.parse import quote

from django.conf import settings
from django.core.cache import cache
from django.db import router
from django.db.models import Q
from django.db.models.deletion import Collector

from users.territorial_scope import (
    get_effective_scopes,
    get_geography_scope_map,
    is_territorial_user,
)

from core.services.geolocation import locate_address

from .models import Dispositivo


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
