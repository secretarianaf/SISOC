"""Días de apertura del CDI, declarados por mes (#3013).

Cada mes responde "¿El CDI abrió el 90% o más de los días de apertura
previstos?" con Sí o No. Un mes sin declarar es "Sin dato". Se puede volver a
declarar un mes ya cargado: se actualiza la misma fila y el audittrail guarda el
valor anterior, el nuevo y quién lo cambió.

El dato no tiene otros efectos: no cambia el Estado del CDI ni lo saca de
listados o descargables.
"""

import re
from datetime import date

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from centrodeinfancia.access import puede_cambiar_dias_apertura_cdi
from centrodeinfancia.models import DiasAperturaCDI

_PERIODO_RE = re.compile(r"^(?P<anio>\d{4})-(?P<mes>\d{2})$")
_VALORES = {"si": True, "no": False}


def normalizar_periodo(valor):
    """Devuelve el primer día del mes de ``valor`` (``date`` o "AAAA-MM")."""
    if isinstance(valor, date):
        return valor.replace(day=1)
    coincidencia = _PERIODO_RE.match(str(valor or "").strip())
    if coincidencia:
        mes = int(coincidencia["mes"])
        if 1 <= mes <= 12:
            return date(int(coincidencia["anio"]), mes, 1)
    raise ValidationError("El mes elegido no es válido.")


def _normalizar_valor(valor):
    if isinstance(valor, bool):
        return valor
    clave = str(valor or "").strip().lower()
    if clave in _VALORES:
        return _VALORES[clave]
    raise ValidationError("Elegí «Sí» o «No».")


def _validar_periodo(centro, periodo):
    mes_actual = timezone.localdate().replace(day=1)
    if periodo > mes_actual:
        raise ValidationError("No se pueden declarar meses futuros.")
    if centro.fecha_inicio and periodo < centro.fecha_inicio.replace(day=1):
        raise ValidationError(
            "El mes elegido es anterior al inicio de actividades del CDI."
        )


def declarar_dias_apertura(*, actor, centro, periodo, abrio_90):
    """Guarda el Sí/No de ``periodo`` en ``centro``.

    Devuelve ``(registro, cambiado)``: ``cambiado`` es False si el mes ya tenía
    ese mismo valor. El alcance territorial ya viene aplicado al buscar
    ``centro``.
    """
    if not puede_cambiar_dias_apertura_cdi(actor):
        raise PermissionDenied(
            "No tenés permiso para declarar los días de apertura del CDI."
        )
    periodo = normalizar_periodo(periodo)
    abrio_90 = _normalizar_valor(abrio_90)
    _validar_periodo(centro, periodo)

    with transaction.atomic():
        registro, creado = DiasAperturaCDI.objects.select_for_update().get_or_create(
            centro=centro,
            periodo=periodo,
            defaults={
                "abrio_90": abrio_90,
                "registrado_por": actor,
                "actualizado_por": actor,
            },
        )
        if creado:
            return registro, True
        if registro.abrio_90 == abrio_90:
            return registro, False
        registro.abrio_90 = abrio_90
        registro.actualizado_por = actor
        # save() y no update(): auditlog engancha las señales de save.
        registro.save()
    return registro, True


def ultimo_dias_apertura(centro):
    """El mes declarado más reciente del CDI, o None ("Sin dato")."""
    return (
        DiasAperturaCDI.objects.filter(centro=centro)
        .select_related("actualizado_por")
        .order_by("-periodo")
        .first()
    )


def historial_dias_apertura(centro):
    """Los meses declarados del CDI, del más reciente al más antiguo."""
    return (
        DiasAperturaCDI.objects.filter(centro=centro)
        .select_related("registrado_por", "actualizado_por")
        .order_by("-periodo")
    )


def _usuario_display(user):
    return (user.get_full_name() or user.username) if user else ""


def _registro_a_dict(registro):
    return {
        "periodo": f"{registro.periodo:%Y-%m}",
        "periodo_display": f"{registro.periodo:%m/%Y}",
        "valor": "si" if registro.abrio_90 else "no",
        "valor_display": "Sí" if registro.abrio_90 else "No",
        "actualizado_por": _usuario_display(registro.actualizado_por),
        "fecha_actualizacion": timezone.localtime(
            registro.fecha_actualizacion
        ).strftime("%d/%m/%Y"),
    }


MESES = (
    ("01", "Enero"),
    ("02", "Febrero"),
    ("03", "Marzo"),
    ("04", "Abril"),
    ("05", "Mayo"),
    ("06", "Junio"),
    ("07", "Julio"),
    ("08", "Agosto"),
    ("09", "Septiembre"),
    ("10", "Octubre"),
    ("11", "Noviembre"),
    ("12", "Diciembre"),
)
# Sin fecha de inicio del CDI, el desplegable de año ofrece estos años hacia atrás.
ANIOS_SIN_FECHA_INICIO = 5


def periodo_desde_post(data):
    """El período del modal: los desplegables ``anio`` y ``mes``, o ``periodo``."""
    periodo = str(data.get("periodo", "") or "").strip()
    if periodo:
        return periodo
    anio = str(data.get("anio", "") or "").strip()
    mes = str(data.get("mes", "") or "").strip()
    return f"{anio}-{mes}" if anio and mes else ""


def _anios(centro, historial):
    """Años del desplegable, del actual hacia atrás (solo enteros)."""
    actual = timezone.localdate().year
    if centro.fecha_inicio:
        desde = min(centro.fecha_inicio.year, actual)
    else:
        desde = actual - ANIOS_SIN_FECHA_INICIO + 1
    for mes in historial:
        desde = min(desde, int(mes["periodo"][:4]))
    return list(range(actual, desde - 1, -1))


def resumen_dias_apertura(centro):
    """Lo que muestra el legajo (nativo y React): último mes, historial y rango.

    ``ultimo`` es None cuando no hay ningún mes declarado ("Sin dato").
    ``anios`` y ``meses`` arman los desplegables del modal; ``mes_minimo`` y
    ``mes_maximo`` ("AAAA-MM") marcan qué meses se pueden elegir.
    """
    historial = [_registro_a_dict(r) for r in historial_dias_apertura(centro)]
    return {
        "ultimo": historial[0] if historial else None,
        "historial": historial,
        "anios": _anios(centro, historial),
        "meses": [{"valor": valor, "nombre": nombre} for valor, nombre in MESES],
        "mes_minimo": (f"{centro.fecha_inicio:%Y-%m}" if centro.fecha_inicio else None),
        "mes_maximo": f"{timezone.localdate():%Y-%m}",
    }
