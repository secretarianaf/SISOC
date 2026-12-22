"""Indicador de bandeja y lecturas por usuario; no modifica el expediente."""

from django.db.models import Exists, OuterRef, Q

from celiaquia.models import (
    ExpedienteNovedad,
    ExpedienteNovedadLectura,
    TipoNovedad,
)
from celiaquia.scope import ROL_COORDINACION, ROL_PROVINCIA, ROL_TECNICO, rol_celiaquia

TIPOS_POR_ROL = {
    ROL_COORDINACION: (TipoNovedad.ENVIADO,),
    ROL_PROVINCIA: (TipoNovedad.SUBSANACION_PEDIDA, TipoNovedad.FINALIZADO),
    ROL_TECNICO: (TipoNovedad.ASIGNADO, TipoNovedad.SUBSANACION_RESPONDIDA),
}


def registrar(expediente_id, tipo, *, destinatario_id=None):
    return ExpedienteNovedad.objects.create(
        expediente_id=expediente_id, tipo=tipo, destinatario_id=destinatario_id
    )


def pendientes(expediente_id, usuario):
    """Aplicar únicamente a expedientes ya acotados por scope_expedientes."""

    tipos = TIPOS_POR_ROL.get(rol_celiaquia(usuario))
    if not tipos:
        return ExpedienteNovedad.objects.none()
    return (
        ExpedienteNovedad.objects.filter(expediente_id=expediente_id, tipo__in=tipos)
        .filter(Q(destinatario__isnull=True) | Q(destinatario=usuario))
        .exclude(lecturas__usuario=usuario)
    )


def anotar_novedades(queryset, usuario):
    return queryset.annotate(tiene_novedad=Exists(pendientes(OuterRef("pk"), usuario)))


def ids_pendientes(expediente, usuario):
    return list(
        pendientes(expediente.pk, usuario).order_by("pk").values_list("pk", flat=True)
    )


def marcar_leidas(expediente, usuario, ids):
    """Confirma solo lo que el detalle entregó, sin consumir novedades posteriores."""

    ids_visibles = pendientes(expediente.pk, usuario).filter(pk__in=ids)
    ExpedienteNovedadLectura.objects.bulk_create(
        [
            ExpedienteNovedadLectura(novedad_id=pk, usuario=usuario)
            for pk in ids_visibles.values_list("pk", flat=True)
        ],
        ignore_conflicts=True,
    )
