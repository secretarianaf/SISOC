"""Payload y comparación de identidad para consumidores de RENAPER."""

from datetime import date, datetime

from django.utils import timezone

from ciudadanos.models import Ciudadano
from core.services.text_encoding import normalize_text, repair_utf8_mojibake


def build_validacion_renaper_payload(result):
    """Usar solo luego de verificar la identidad contra una respuesta confiable."""
    return {
        "estado_validacion_renaper": Ciudadano.RENAPER_VALIDADO,
        "fecha_validacion_renaper": timezone.now(),
        "datos_renaper": result.get("datos_api") or result.get("data") or {},
        "origen_dato": "renaper",
    }


def _fecha_identidad(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    for formato in ("%Y-%m-%d", "%d/%m/%Y", "%Y/%m/%d", "%Y%m%d"):
        try:
            return datetime.strptime(str(value or "").strip(), formato).date()
        except ValueError:
            continue
    return None


def _texto_identidad(value):
    return normalize_text(repair_utf8_mojibake(str(value or "")))


def campos_identidad_discrepantes(datos_locales, datos_renaper):
    """Devuelve qué campos de identidad no coinciden con RENAPER, sin sus valores.

    Cada ítem es ``{"campo", "motivo"}``; ``motivo`` es ``faltante`` si RENAPER
    no informó el campo (o la fecha no se puede interpretar) y ``no_coincide``
    si ambos valores existen y difieren, o si el local está vacío.
    """
    discrepancias = []
    for campo in ("nombre", "apellido"):
        remoto = _texto_identidad(datos_renaper.get(campo))
        if not remoto:
            discrepancias.append({"campo": campo, "motivo": "faltante"})
        elif _texto_identidad(datos_locales.get(campo)) != remoto:
            discrepancias.append({"campo": campo, "motivo": "no_coincide"})
    fecha_remota = _fecha_identidad(datos_renaper.get("fecha_nacimiento"))
    fecha_local = _fecha_identidad(datos_locales.get("fecha_nacimiento"))
    if fecha_remota is None:
        discrepancias.append({"campo": "fecha_nacimiento", "motivo": "faltante"})
    elif fecha_local != fecha_remota:
        discrepancias.append({"campo": "fecha_nacimiento", "motivo": "no_coincide"})
    return discrepancias


def identidad_coincide(datos_locales, datos_renaper):
    """Compara identidad completa reparando mojibake y normalizando diacríticos."""
    return not campos_identidad_discrepantes(datos_locales, datos_renaper)
