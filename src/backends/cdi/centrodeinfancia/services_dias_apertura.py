"""Días de apertura del CDI, declarados por mes (#3013).

Cada mes responde "¿El CDI abrió el 90% o más de los días de apertura
previstos?" con Sí o No. Un mes sin declarar es "Sin dato".

Reglas del área:

- Se carga una sola vez por mes y no se edita. Solo SIMEPI Administrador
  corrige un mes ya cargado, con un motivo obligatorio.
- Solo se puede cargar el mes anterior y el mes en curso; nunca un mes futuro.
- Solo los meses en que el CDI abre (``meses_funcionamiento``). Si el CDI no
  tiene cargados sus meses de funcionamiento, el legajo avisa que faltan y
  no habilita nuevas declaraciones.

Para un mes, cada CDI queda en uno de cuatro valores (``estados_del_mes``):
``si``, ``no``, ``pendiente`` (se puede cargar y todavía no se cargó) o
``sin_dato``. Los usan el Excel de reportes y el filtro del listado.

El dato no tiene otros efectos: no cambia el Estado del CDI ni lo saca de
listados o descargables.
"""

import re
from datetime import date

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Case, CharField, Value, When
from django.utils import timezone

from centrodeinfancia.access import (
    puede_cambiar_dias_apertura_cdi,
    puede_corregir_dias_apertura_cdi,
)
from centrodeinfancia.models import CentroDeInfancia, DiasAperturaCDI

_PERIODO_RE = re.compile(r"^(?P<anio>\d{4})-(?P<mes>\d{2})$")
_VALORES = {"si": True, "no": False}

# Mismo orden y claves que OPCIONES_MESES de ``meses_funcionamiento``.
NOMBRES_MESES = (
    ("enero", "Enero"),
    ("febrero", "Febrero"),
    ("marzo", "Marzo"),
    ("abril", "Abril"),
    ("mayo", "Mayo"),
    ("junio", "Junio"),
    ("julio", "Julio"),
    ("agosto", "Agosto"),
    ("septiembre", "Septiembre"),
    ("octubre", "Octubre"),
    ("noviembre", "Noviembre"),
    ("diciembre", "Diciembre"),
)

YA_CARGADO = (
    "Los días de apertura de {mes} ya fueron cargados y no se pueden modificar."
)
FUERA_DE_VENTANA = "Solo se puede cargar el mes anterior o el mes en curso."
MES_CERRADO = "El CDI no funciona en {mes} según sus meses de funcionamiento."
ANTES_DEL_INICIO = "El mes elegido es anterior al inicio de actividades del CDI."
SIN_CALENDARIO = "El CDI no tiene cargados sus meses de funcionamiento."
SIN_CARGAR = "{mes} no tiene respuesta cargada: no hay nada para corregir."
SIN_MOTIVO = "Indicá el motivo de la corrección."
MISMO_VALOR = "{mes} ya tiene la respuesta «{valor}»."
MOTIVO_MAX = 500

SI = "si"
NO = "no"
PENDIENTE = "pendiente"
SIN_DATO = "sin_dato"
ESTADOS_MES = (
    (SI, "Sí"),
    (NO, "No"),
    (PENDIENTE, "Pendiente"),
    (SIN_DATO, "Sin dato"),
)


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


def periodo_desde_post(data):
    """El mes elegido en el modal ("AAAA-MM")."""
    return str(data.get("periodo", "") or "").strip()


def nombre_mes(periodo):
    """ "Noviembre 2026"."""
    return f"{NOMBRES_MESES[periodo.month - 1][1]} {periodo.year}"


def meses_ventana(hoy=None):
    """El mes anterior y el mes en curso, en ese orden."""
    actual = (hoy or timezone.localdate()).replace(day=1)
    anterior = (
        actual.replace(year=actual.year - 1, month=12)
        if actual.month == 1
        else actual.replace(month=actual.month - 1)
    )
    return [anterior, actual]


def sin_meses_funcionamiento(centro):
    return not centro.meses_funcionamiento


def _motivo_no_habilitado(centro, periodo):
    """Por qué ``periodo`` no se puede cargar en ``centro`` (None si se puede)."""
    if centro.fecha_inicio and periodo < centro.fecha_inicio.replace(day=1):
        return ANTES_DEL_INICIO
    if sin_meses_funcionamiento(centro):
        return SIN_CALENDARIO
    clave = NOMBRES_MESES[periodo.month - 1][0]
    if clave not in centro.meses_funcionamiento:
        return MES_CERRADO.format(mes=NOMBRES_MESES[periodo.month - 1][1].lower())
    return None


def meses_pendientes(centro, hoy=None):
    """Los meses de la ventana que el CDI todavía puede cargar."""
    ventana = meses_ventana(hoy)
    declarados = set(
        DiasAperturaCDI.objects.filter(centro=centro, periodo__in=ventana).values_list(
            "periodo", flat=True
        )
    )
    return [
        periodo
        for periodo in ventana
        if periodo not in declarados and _motivo_no_habilitado(centro, periodo) is None
    ]


def declarar_dias_apertura(*, actor, centro, periodo, abrio_90):
    """Guarda el Sí/No de ``periodo`` en ``centro``. Devuelve el registro.

    El alcance territorial ya viene aplicado al buscar ``centro``.
    """
    if not puede_cambiar_dias_apertura_cdi(actor, centro):
        raise PermissionDenied(
            "No tenés permiso para declarar los días de apertura del CDI."
        )
    periodo = normalizar_periodo(periodo)
    abrio_90 = _normalizar_valor(abrio_90)
    if periodo not in meses_ventana():
        raise ValidationError(FUERA_DE_VENTANA)
    motivo = _motivo_no_habilitado(centro, periodo)
    if motivo:
        raise ValidationError(motivo)
    if DiasAperturaCDI.objects.filter(centro=centro, periodo=periodo).exists():
        raise ValidationError(YA_CARGADO.format(mes=nombre_mes(periodo).lower()))
    try:
        with transaction.atomic():
            return DiasAperturaCDI.objects.create(
                centro=centro,
                periodo=periodo,
                abrio_90=abrio_90,
                registrado_por=actor,
                actualizado_por=actor,
            )
    except IntegrityError as exc:
        # Dos envíos a la vez: la restricción única deja pasar solo el primero.
        raise ValidationError(
            YA_CARGADO.format(mes=nombre_mes(periodo).lower())
        ) from exc


def corregir_dias_apertura(*, actor, centro, periodo, abrio_90, motivo):
    """Corrige la respuesta ya cargada de ``periodo``. Devuelve el registro.

    Cualquier mes cargado, sin la ventana de carga. El cambio queda en la fila
    (quién, cuándo y por qué) y en el audittrail.
    """
    if not puede_corregir_dias_apertura_cdi(actor):
        raise PermissionDenied(
            "No tenés permiso para corregir los días de apertura del CDI."
        )
    periodo = normalizar_periodo(periodo)
    abrio_90 = _normalizar_valor(abrio_90)
    motivo = str(motivo or "").strip()
    if not motivo:
        raise ValidationError(SIN_MOTIVO)
    if len(motivo) > MOTIVO_MAX:
        raise ValidationError(
            f"El motivo no puede superar los {MOTIVO_MAX} caracteres."
        )
    with transaction.atomic():
        registro = (
            DiasAperturaCDI.objects.select_for_update()
            .filter(centro=centro, periodo=periodo)
            .first()
        )
        if registro is None:
            raise ValidationError(SIN_CARGAR.format(mes=nombre_mes(periodo)))
        if registro.abrio_90 == abrio_90:
            raise ValidationError(
                MISMO_VALOR.format(
                    mes=nombre_mes(periodo), valor="Sí" if abrio_90 else "No"
                )
            )
        registro.abrio_90 = abrio_90
        registro.actualizado_por = actor
        registro.fecha_correccion = timezone.now()
        registro.motivo_correccion = motivo
        # save() y no update(): auditlog engancha las señales de save.
        registro.save()
    return registro


def estados_del_mes(centros, periodo, hoy=None):
    """``{centro_id: si | no | pendiente | sin_dato}`` de ``periodo``.

    ``centros`` es un queryset de CentroDeInfancia (ya acotado por alcance).
    Dos consultas en total, sin importar cuántos CDI haya.
    """
    ids = centros.order_by().values("pk")
    respuestas = dict(
        DiasAperturaCDI.objects.filter(centro_id__in=ids, periodo=periodo).values_list(
            "centro_id", "abrio_90"
        )
    )
    en_ventana = periodo in meses_ventana(hoy)
    estados = {}
    for centro in CentroDeInfancia.objects.filter(pk__in=ids).only(
        "id", "meses_funcionamiento", "fecha_inicio"
    ):
        if centro.pk in respuestas:
            estados[centro.pk] = SI if respuestas[centro.pk] else NO
        elif en_ventana and _motivo_no_habilitado(centro, periodo) is None:
            estados[centro.pk] = PENDIENTE
        else:
            estados[centro.pk] = SIN_DATO
    return estados


def anotar_dias_apertura(queryset, campo, periodo):
    """Agrega a ``queryset`` la anotación ``campo`` con el estado de ``periodo``.

    El estado se calcula en Python (``estados_del_mes``) porque depende de
    ``meses_funcionamiento`` (JSON) y de la ventana de carga; acá se vuelca como
    ``CASE WHEN id IN (...)`` para que el filtro avanzado lo use como un campo.
    """
    por_estado = {}
    for centro_id, estado in estados_del_mes(queryset, periodo).items():
        por_estado.setdefault(estado, []).append(centro_id)
    casos = [
        When(pk__in=ids, then=Value(estado))
        for estado, ids in por_estado.items()
        if estado != SIN_DATO
    ]
    anotacion = (
        Case(*casos, default=Value(SIN_DATO), output_field=CharField())
        if casos
        else Value(SIN_DATO, output_field=CharField())
    )
    return queryset.annotate(**{campo: anotacion})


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
        "registrado_por": _usuario_display(registro.registrado_por),
        "fecha_registro": timezone.localtime(registro.fecha_registro).strftime(
            "%d/%m/%Y"
        ),
        # La última corrección, si la hubo (None si el mes no se corrigió).
        "correccion": (
            {
                "por": _usuario_display(registro.actualizado_por),
                "fecha": timezone.localtime(registro.fecha_correccion).strftime(
                    "%d/%m/%Y"
                ),
                "motivo": registro.motivo_correccion,
            }
            if registro.fecha_correccion
            else None
        ),
    }


def resumen_dias_apertura(centro):
    """Lo que muestra el legajo (nativo y React).

    - ``ultimo``: el mes declarado más reciente, o None ("Sin dato").
    - ``historial``: los meses declarados.
    - ``pendientes``: los meses que se pueden cargar hoy (como mucho dos). Si hay
      alguno, el legajo muestra "Pendiente".
    - ``sin_meses_funcionamiento``: el CDI no tiene cargados sus meses de
      funcionamiento.
    """
    historial = [_registro_a_dict(r) for r in historial_dias_apertura(centro)]
    return {
        "ultimo": historial[0] if historial else None,
        "historial": historial,
        "pendientes": [
            {"periodo": f"{p:%Y-%m}", "nombre": nombre_mes(p)}
            for p in meses_pendientes(centro)
        ],
        "sin_meses_funcionamiento": sin_meses_funcionamiento(centro),
    }
