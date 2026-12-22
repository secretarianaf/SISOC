"""Intentos de validación RENAPER al dar de alta una ficha de la nómina CDI.

Clasifica el resultado de la reconsulta y lo guarda sin valores de RENAPER:
solo el resultado, los campos que no coincidieron o faltaron y un código de
error. La identidad local nunca se modifica desde acá.
"""

import logging
from dataclasses import dataclass, field

from django.utils import timezone

from centrodeinfancia.models import ValidacionRenaperNomina
from ciudadanos.services_renaper_validacion import (
    build_validacion_renaper_payload,
    campos_identidad_discrepantes,
)

logger = logging.getLogger(__name__)

ETIQUETAS_CAMPO = {
    "nombre": "Nombre",
    "apellido": "Apellido",
    "fecha_nacimiento": "Fecha de nacimiento",
}
ETIQUETAS_MOTIVO = {"no_coincide": "no coincide", "faltante": "falta"}
ERROR_TIPO_MAX = 40


@dataclass
class IntentoRenaper:
    """Resultado clasificado de un intento; ``payload`` es el del Ciudadano."""

    resultado: str
    campos: list = field(default_factory=list)
    error_tipo: str = ""
    payload: dict = field(default_factory=lambda: {"origen_dato": "manual"})


def _error_tecnico(error_tipo):
    return IntentoRenaper(
        ValidacionRenaperNomina.RESULTADO_ERROR_TECNICO,
        error_tipo=str(error_tipo or "desconocido")[:ERROR_TIPO_MAX],
    )


def _clasificar_error(result):
    error_tipo = result.get("error_type")
    if error_tipo == "no_match":
        return IntentoRenaper(
            ValidacionRenaperNomina.RESULTADO_SIN_COINCIDENCIA, error_tipo=error_tipo
        )
    if error_tipo == "fallecido":
        return IntentoRenaper(
            ValidacionRenaperNomina.RESULTADO_FALLECIDO, error_tipo=error_tipo
        )
    if error_tipo == "datos_incompletos":
        campos = [
            {"campo": campo, "motivo": "faltante"}
            for campo in result.get("campos_faltantes") or ()
            if campo in ETIQUETAS_CAMPO
        ]
        if campos:
            return IntentoRenaper(
                ValidacionRenaperNomina.RESULTADO_DISCREPANCIA,
                campos=campos,
                error_tipo=error_tipo,
            )
    return _error_tecnico(error_tipo)


def evaluar_intento_renaper(cleaned_data, valores_firmados, consultar):
    """Clasifica el intento de alta; ``None`` si no hubo intento real.

    ``valores_firmados`` es la identidad que RENAPER devolvió al precargar (token
    firmado, nunca el POST). ``consultar(dni)`` reconsulta RENAPER fuera de la
    transacción de alta.
    """
    dni = cleaned_data.get("dni")
    if not valores_firmados or not dni or str(dni) != str(valores_firmados.get("dni")):
        return None
    campos = campos_identidad_discrepantes(cleaned_data, valores_firmados)
    if campos:
        return IntentoRenaper(ValidacionRenaperNomina.RESULTADO_DISCREPANCIA, campos)
    try:
        result = consultar(str(valores_firmados["dni"]))
    except Exception:  # pylint: disable=broad-exception-caught
        logger.warning("No se pudo revalidar la precarga RENAPER de nómina CDI.")
        return _error_tecnico("excepcion")
    return _clasificar_respuesta(result, valores_firmados)


def _clasificar_respuesta(result, valores_firmados):
    if not result.get("success"):
        return _clasificar_error(result)
    data = result.get("data") or {}
    if str(data.get("documento") or data.get("dni")) != str(valores_firmados["dni"]):
        return IntentoRenaper(ValidacionRenaperNomina.RESULTADO_SIN_COINCIDENCIA)
    campos = campos_identidad_discrepantes(valores_firmados, data)
    if campos:
        return IntentoRenaper(ValidacionRenaperNomina.RESULTADO_DISCREPANCIA, campos)
    return IntentoRenaper(
        ValidacionRenaperNomina.RESULTADO_VALIDADO,
        payload=build_validacion_renaper_payload(result),
    )


def registrar_intento_renaper(nomina, intento, usuario):
    """Guarda el intento; llamar dentro de la transacción que creó la nómina."""
    if intento is None:
        return None
    return ValidacionRenaperNomina.objects.create(
        nomina=nomina,
        resultado=intento.resultado,
        campos=intento.campos,
        error_tipo=intento.error_tipo,
        usuario=usuario if getattr(usuario, "pk", None) else None,
    )


def intentos_para_ficha(nomina):
    """Intentos de la ficha listos para mostrar: fecha, resultado y campos."""
    filas = []
    for intento in nomina.validaciones_renaper.all():
        detalle = "; ".join(
            f"{ETIQUETAS_CAMPO.get(c.get('campo'), c.get('campo'))}: "
            f"{ETIQUETAS_MOTIVO.get(c.get('motivo'), c.get('motivo'))}"
            for c in intento.campos or ()
        )
        fecha = timezone.localtime(intento.fecha).strftime("%d/%m/%Y %H:%M")
        filas.append(
            {
                "titulo": f"{fecha} — {intento.get_resultado_display()}",
                "detalle": detalle,
            }
        )
    return filas
