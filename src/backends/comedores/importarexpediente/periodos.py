"""Reglas de lotes principales, complementarios y períodos de pago (#2926, RF-4).

Se aplican al subir el archivo y otra vez al confirmarlo, porque entre una cosa
y la otra se pueden importar otros lotes del mismo período.
"""

from functools import reduce
from operator import or_

from django.db.models import Case, Exists, Max, OuterRef, Q, Value, When

from expedientespagos.models import ExpedientePago

from importarexpediente.models import (
    TIPO_LOTE_COMPLEMENTARIO,
    TIPO_LOTE_PRINCIPAL,
    ArchivosImportados,
    PeriodoPago,
    RegistroImportado,
    clave_periodo_pago,
)

EXPEDIENTE_DUPLICADO = (
    "No se puede adjuntar el archivo ya que el expediente de pago se encuentra "
    "cargado anteriormente"
)
NUMEROS_POR_CONSULTA = 100

SIN_PERIODO = (
    "No se pudo identificar el período del archivo: tiene que informar el "
    "mes y el año de pago."
)
SIN_PRINCIPAL = "Elegí el lote principal al que pertenece el complementario."
PRINCIPAL_NO_VALIDA = (
    "El lote principal elegido no existe o todavía no fue importado. Un "
    "complementario solo se puede asociar a una principal importada."
)


def obtener_periodo(mes_pago, ano_pago):
    """Período del mes y año de pago, creado si no existe. None si no se lee."""
    clave = clave_periodo_pago(mes_pago, ano_pago)
    if clave is None:
        return None
    periodo, _ = PeriodoPago.objects.get_or_create(ano=clave[0], mes=clave[1])
    return periodo


def filtro_periodos_anteriores(clave, prefijo=""):
    ano, mes = clave
    return Q(**{f"{prefijo}ano__lt": ano}) | Q(
        **{f"{prefijo}ano": ano, f"{prefijo}mes__lt": mes}
    )


def principales_para_complementar():
    """Principales importadas cuyo período sigue abierto."""
    return (
        ArchivosImportados.objects.filter(
            tipo_lote=TIPO_LOTE_PRINCIPAL,
            importacion_completada=True,
            periodo__isnull=False,
            periodo__cerrado_en__isnull=True,
        )
        .select_related("periodo")
        .order_by("-periodo__ano", "-periodo__mes", "-id")
    )


def ultimo_periodo_principal():
    """Último período con una principal importada."""
    return (
        PeriodoPago.objects.filter(
            lotes__tipo_lote=TIPO_LOTE_PRINCIPAL,
            lotes__importacion_completada=True,
        )
        .order_by("-ano", "-mes")
        .first()
    )


def mensaje_periodo_cerrado(periodo):
    return (
        f"El período {periodo} está cerrado y no admite complementarios. Para "
        "cargarlo, primero deshacé la principal del período siguiente, cargá el "
        "complementario y volvé a cargar esa principal."
    )


def _motivo_principal(periodo, lote):
    otras = ArchivosImportados.objects.filter(
        tipo_lote=TIPO_LOTE_PRINCIPAL, periodo=periodo
    )
    if lote is not None:
        otras = otras.exclude(pk=lote.pk)
    if otras.exists():
        return (
            f"Ya hay un lote principal para el período {periodo}. Para sumar "
            "comedores a ese período, cargá un lote complementario; para "
            "reemplazar la principal, primero eliminala o deshacé su importación."
        )
    ultimo = ultimo_periodo_principal()
    if ultimo is not None and ultimo.clave > periodo.clave:
        return (
            f"No se puede cargar una principal del período {periodo} porque ya "
            f"hay una principal del período {ultimo}, que es posterior."
        )
    return None


def _motivo_complementario(periodo, lote_principal):
    if lote_principal is None:
        return SIN_PRINCIPAL
    if (
        lote_principal.tipo_lote != TIPO_LOTE_PRINCIPAL
        or not lote_principal.importacion_completada
        or lote_principal.periodo_id is None
    ):
        return PRINCIPAL_NO_VALIDA
    if lote_principal.periodo.cerrado:
        return mensaje_periodo_cerrado(lote_principal.periodo)
    if lote_principal.periodo_id != periodo.pk:
        return (
            f"El archivo es del período {periodo}, pero la principal elegida es "
            f"del período {lote_principal.periodo}. Un complementario tiene que "
            "ser del mismo período que su principal."
        )
    return None


def motivo_rechazo_lote(tipo_lote, periodo, lote_principal=None, lote=None):
    """Explica por qué el lote no se puede cargar o confirmar, o None si se puede.

    ``lote`` es el lote ya guardado (al confirmar), para no compararlo consigo.
    """
    if periodo is None:
        return SIN_PERIODO
    if tipo_lote == TIPO_LOTE_COMPLEMENTARIO:
        return _motivo_complementario(periodo, lote_principal)
    return _motivo_principal(periodo, lote)


def _ultimo_lote_deshacible():
    """Ultimo lote importado que guardo los estados previos de los comedores."""
    return (
        ArchivosImportados.objects.filter(
            importacion_completada=True,
            fecha_importacion__isnull=False,
        )
        .order_by("-fecha_importacion", "-id")
        .first()
    )


def motivo_no_deshacer_importacion(batch):
    """Explica por que no se puede deshacer la importacion del lote, o None si se puede."""
    if not batch.importacion_completada:
        return "Este lote todavía no fue importado."
    if batch.fecha_importacion is None:
        return (
            "Este lote se importó antes de que el sistema guardara cómo "
            "estaban los comedores, por eso no se puede deshacer."
        )
    if (
        batch.tipo_lote == TIPO_LOTE_PRINCIPAL
        and batch.complementarios.filter(importacion_completada=True).exists()
    ):
        return (
            "Esta principal tiene complementarios importados. Primero deshacé "
            "sus complementarios."
        )
    ultimo = _ultimo_lote_deshacible()
    if ultimo is not None and ultimo.pk != batch.pk:
        return (
            "Solo se puede deshacer el último lote importado. "
            "Primero deshacé los lotes importados después de este."
        )
    if batch.tipo_lote == TIPO_LOTE_PRINCIPAL and motivo_rechazo_lote(
        batch.tipo_lote, batch.periodo, lote=batch
    ):
        return (
            "No se puede deshacer esta principal porque no se podría volver a "
            "importar con las reglas de período actuales."
        )
    return None


def comedores_del_periodo(periodo, excluir_lote=None):
    """Comedores que ya figuran en algún lote importado del período."""
    if periodo is None:
        return set()
    registros = RegistroImportado.objects.filter(
        exito_importacion__archivo_importado__periodo=periodo,
        exito_importacion__archivo_importado__importacion_completada=True,
    )
    if excluir_lote is not None:
        registros = registros.exclude(exito_importacion__archivo_importado=excluir_lote)
    return set(registros.values_list("expediente_pago__comedor_id", flat=True))


def _numeros_en_uso(queryset, campo, numeros):
    """Consulta por grupos sin cambiar la comparación insensible de la base."""
    lookup = f"{campo}__iexact"
    for inicio in range(0, len(numeros), NUMEROS_POR_CONSULTA):
        bloque = numeros[inicio : inicio + NUMEROS_POR_CONSULTA]
        condiciones = {
            f"n{indice}": Q(**{lookup: numero}) for indice, numero in enumerate(bloque)
        }
        coincidencias = queryset.filter(reduce(or_, condiciones.values())).aggregate(
            **{
                alias: Max(Case(When(condicion, then=Value(1)), default=Value(0)))
                for alias, condicion in condiciones.items()
            }
        )
        for indice, numero in enumerate(bloque):
            if coincidencias[f"n{indice}"]:
                yield numero


def numeros_en_conflicto(numeros, *, lote_id=None, principal_id=None):
    """Solo exime las cabeceras y expedientes propios de la principal elegida."""
    numeros = list(dict.fromkeys(numero for numero in numeros if numero))
    if not numeros:
        return set()

    archivos = ArchivosImportados.objects.exclude(
        pk__in=[pk for pk in (lote_id, principal_id) if pk is not None]
    )
    expedientes = ExpedientePago.objects.all()
    if principal_id is not None:
        vinculos = RegistroImportado.objects.filter(expediente_pago_id=OuterRef("pk"))
        a_principal = vinculos.filter(
            exito_importacion__archivo_importado_id=principal_id
        )
        a_otro_lote = vinculos.exclude(
            exito_importacion__archivo_importado_id=principal_id
        )
        # Un expediente sin lote, o vinculado también a otro, no se puede eximir.
        expedientes = expedientes.filter(~Exists(a_principal) | Exists(a_otro_lote))

    conflictos = set(_numeros_en_uso(archivos, "numero_expediente_pago", numeros))
    conflictos.update(
        _numeros_en_uso(
            expedientes,
            "expediente_pago",
            [numero for numero in numeros if numero not in conflictos],
        )
    )
    return conflictos


def errores_de_fila(periodo, mes_pago, ano_pago, comedor_id, comedores_ocupados):
    """Errores de período y de comedor repetido de una fila."""
    errores = []
    clave = clave_periodo_pago(mes_pago, ano_pago)
    if periodo is not None and clave is not None and clave != periodo.clave:
        errores.append(
            f"El mes y año de pago de la fila ({clave[1]:02d}/{clave[0]}) no "
            f"coincide con el período del lote ({periodo})."
        )
    if comedor_id is not None and comedor_id in comedores_ocupados:
        errores.append(
            f"El comedor {comedor_id} ya figura en otro lote del período "
            f"{periodo}. Un comedor no puede repetirse entre la principal y sus "
            "complementarios."
        )
    return errores


def periodos_previos_con_carga(periodo):
    """Períodos anteriores con lotes importados que traen mes de convenio.

    Van del más reciente al más antiguo, con la fecha de subida de su último
    lote. Un período sin carga no existe acá, así que no cuenta como ausencia.
    """
    return list(
        PeriodoPago.objects.filter(
            filtro_periodos_anteriores(periodo.clave),
            lotes__importacion_completada=True,
            lotes__exitos__registros__expediente_pago__mes_convenio__isnull=False,
        )
        .annotate(ultima_subida=Max("lotes__fecha_subida"))
        .order_by("-ano", "-mes")
        .values_list("id", "ultima_subida")
    )


def presencia_por_periodo(periodo_ids, programa_id):
    """Comedores del programa que figuran en algún lote importado de cada período."""
    presencia = {periodo_id: set() for periodo_id in periodo_ids}
    rows = (
        RegistroImportado.objects.filter(
            exito_importacion__archivo_importado__periodo_id__in=periodo_ids,
            exito_importacion__archivo_importado__importacion_completada=True,
            expediente_pago__mes_convenio__isnull=False,
            expediente_pago__comedor__programa_id=programa_id,
        )
        .values_list(
            "exito_importacion__archivo_importado__periodo_id",
            "expediente_pago__comedor_id",
        )
        .distinct()
    )
    for periodo_id, comedor_id in rows:
        presencia.setdefault(periodo_id, set()).add(comedor_id)
    return presencia


def periodo_tiene_carga(periodo):
    return RegistroImportado.objects.filter(
        exito_importacion__archivo_importado__periodo=periodo,
        exito_importacion__archivo_importado__importacion_completada=True,
        expediente_pago__mes_convenio__isnull=False,
    ).exists()


def periodo_ids_desde(previous_periods, since):
    if since is None:
        return [periodo_id for periodo_id, _fecha in previous_periods]
    return [
        periodo_id
        for periodo_id, fecha in previous_periods
        if fecha is not None and fecha >= since
    ]
