import re

from django.db import transaction
from django.db.models import Prefetch, Q
from django.http import Http404
from django.utils import timezone

from iam.services import user_has_permission_code
from comunicados.models import (
    Comunicado,
    EstadoComunicado,
    SubtipoComunicado,
    TipoComunicado,
)
from comedores.models import Comedor
from pwa.models import LecturaMensajePWA
from pwa.services.auditoria_operacion_service import registrar_evento_operacion
from rendicioncuentasmensual.models import RendicionCuentaMensual
from pwa.models import AccesoComedorPWA
from pwa.services.accesos import (
    get_access_rows,
    get_accessible_comedor_ids,
    is_coordinador_equipo_tecnico_pwa,
)
from pwa.view_helpers import build_mensaje_espacio_summary

MOBILE_RENDICION_PERMISSION_CODE = "rendicioncuentasmensual.manage_mobile_rendicion"
RENDICION_MESSAGE_ACTION_MARKER = "[SISOC_ACCION]rendicion_detalle:"
RENDICION_MESSAGE_ACTION_RE = re.compile(
    re.escape(RENDICION_MESSAGE_ACTION_MARKER) + r"(?P<rendicion_id>\d+)"
)
ACCION_MENSAJE_RE = re.compile(
    r"\[SISOC_ACCION\](?P<action>[^\[]+)\[/SISOC_ACCION\]",
    re.MULTILINE,
)


def parse_accion_mensaje(cuerpo) -> dict | None:
    """Acción embebida en el cuerpo de un comunicado, como la expone la PWA."""
    match = ACCION_MENSAJE_RE.search(str(cuerpo or ""))
    if not match:
        return None
    action_type, separator, value = match.group("action").strip().partition(":")
    if action_type != "rendicion_detalle" or not separator:
        return None
    try:
        rendicion_id = int(value)
    except (TypeError, ValueError):
        return None
    return {
        "tipo": "rendicion_detalle",
        "rendicion_id": rendicion_id,
    }


def _seccion_mensaje(subtipo) -> str:
    if subtipo == SubtipoComunicado.INSTITUCIONAL:
        return "general"
    if subtipo == SubtipoComunicado.ORGANIZACIONES:
        return "organizacion"
    return "espacio"


def _assert_user_has_comedor_access(*, user, comedor_id: int) -> None:
    if comedor_id not in set(get_accessible_comedor_ids(user)):
        raise Http404("Espacio no encontrado.")


def _get_user_organizacion_access_ids(user) -> set[int]:
    return set(
        get_access_rows(user)
        .filter(
            tipo_asociacion=AccesoComedorPWA.TIPO_ASOCIACION_ORGANIZACION,
            organizacion_id__isnull=False,
        )
        .values_list("organizacion_id", flat=True)
        .distinct()
    )


def _visible_messages_queryset(*, comedor_id: int, user):
    organizacion_id = (
        Comedor.objects.filter(pk=comedor_id)
        .values_list("organizacion_id", flat=True)
        .first()
    )
    destinatarios_filter = (
        Q(subtipo=SubtipoComunicado.INSTITUCIONAL)
        | Q(
            subtipo=SubtipoComunicado.COMEDORES,
            para_todos_comedores=True,
        )
        | Q(
            subtipo=SubtipoComunicado.COMEDORES,
            comedores__id=comedor_id,
        )
    )
    if organizacion_id and organizacion_id in _get_user_organizacion_access_ids(user):
        destinatarios_filter |= Q(
            subtipo=SubtipoComunicado.ORGANIZACIONES,
            organizaciones__id=organizacion_id,
        )

    return (
        Comunicado.objects.filter(
            tipo=TipoComunicado.EXTERNO,
            subtipo__in=(
                SubtipoComunicado.INSTITUCIONAL,
                SubtipoComunicado.COMEDORES,
                SubtipoComunicado.ORGANIZACIONES,
            ),
            estado=EstadoComunicado.PUBLICADO,
        )
        .filter(
            Q(fecha_vencimiento__isnull=True) | Q(fecha_vencimiento__gt=timezone.now())
        )
        .filter(destinatarios_filter)
        .distinct()
        .order_by("-fecha_publicacion", "-fecha_creacion", "-id")
    )


def _extract_rendicion_id_from_comunicado(comunicado) -> int | None:
    cuerpo = str(getattr(comunicado, "cuerpo", "") or "")
    match = RENDICION_MESSAGE_ACTION_RE.search(cuerpo)
    if not match:
        return None
    try:
        return int(match.group("rendicion_id"))
    except (TypeError, ValueError):
        return None


def _filter_out_finalized_rendicion_messages(items):
    rendicion_ids = {
        rendicion_id
        for item in items
        for rendicion_id in [_extract_rendicion_id_from_comunicado(item)]
        if rendicion_id is not None
    }
    if not rendicion_ids:
        return items

    finalizadas = set(
        RendicionCuentaMensual.objects.filter(
            id__in=rendicion_ids,
            estado=RendicionCuentaMensual.ESTADO_FINALIZADA,
        ).values_list("id", flat=True)
    )
    if not finalizadas:
        return items

    return [
        item
        for item in items
        if _extract_rendicion_id_from_comunicado(item) not in finalizadas
    ]


def list_mensajes_for_espacio(*, comedor_id: int, user):
    _assert_user_has_comedor_access(user=user, comedor_id=comedor_id)
    accessible_comedor_ids = get_accessible_comedor_ids(user)
    queryset = _visible_messages_queryset(comedor_id=comedor_id, user=user)
    if not (
        is_coordinador_equipo_tecnico_pwa(user)
        or user_has_permission_code(user, MOBILE_RENDICION_PERMISSION_CODE)
    ):
        queryset = queryset.exclude(cuerpo__contains=RENDICION_MESSAGE_ACTION_MARKER)
    lecturas_qs = LecturaMensajePWA.objects.filter(
        user=user,
        comedor_id__in=accessible_comedor_ids,
    ).order_by("-fecha_visto", "-id")
    items = list(
        queryset.prefetch_related(
            "adjuntos",
            Prefetch(
                "lecturas_pwa",
                queryset=lecturas_qs,
                to_attr="lecturas_pwa_usuario_espacio",
            ),
        )
    )
    return _filter_out_finalized_rendicion_messages(items)


def _visible_messages_for_espacios(*, comedor_ids, user, org_ids):
    """Comunicados visibles en al menos uno de los espacios, con las reglas de
    `_visible_messages_queryset` y `list_mensajes_for_espacio`."""
    destinatarios_filter = (
        Q(subtipo=SubtipoComunicado.INSTITUCIONAL)
        | Q(subtipo=SubtipoComunicado.COMEDORES, para_todos_comedores=True)
        | Q(subtipo=SubtipoComunicado.COMEDORES, comedores__id__in=comedor_ids)
    )
    if org_ids:
        destinatarios_filter |= Q(
            subtipo=SubtipoComunicado.ORGANIZACIONES,
            organizaciones__id__in=org_ids,
        )
    queryset = (
        Comunicado.objects.filter(
            tipo=TipoComunicado.EXTERNO,
            subtipo__in=(
                SubtipoComunicado.INSTITUCIONAL,
                SubtipoComunicado.COMEDORES,
                SubtipoComunicado.ORGANIZACIONES,
            ),
            estado=EstadoComunicado.PUBLICADO,
        )
        .filter(
            Q(fecha_vencimiento__isnull=True) | Q(fecha_vencimiento__gt=timezone.now())
        )
        .filter(destinatarios_filter)
    )
    if not (
        is_coordinador_equipo_tecnico_pwa(user)
        or user_has_permission_code(user, MOBILE_RENDICION_PERMISSION_CODE)
    ):
        queryset = queryset.exclude(cuerpo__contains=RENDICION_MESSAGE_ACTION_MARKER)
    ids = set(queryset.values_list("id", flat=True))
    comunicados = list(
        Comunicado.objects.filter(id__in=ids)
        .order_by()
        .only("id", "subtipo", "para_todos_comedores", "cuerpo")
    )
    return _filter_out_finalized_rendicion_messages(comunicados)


def _destinos_por_comunicado(*, comunicado_ids, comedor_ids, org_ids):
    """Espacios y organizaciones del alcance a los que apunta cada comunicado."""
    comedores = {}
    for comunicado_id, comedor_id in Comunicado.comedores.through.objects.filter(
        comunicado_id__in=comunicado_ids, comedor_id__in=comedor_ids
    ).values_list("comunicado_id", "comedor_id"):
        comedores.setdefault(comunicado_id, set()).add(comedor_id)
    organizaciones = {}
    if org_ids:
        for comunicado_id, org_id in Comunicado.organizaciones.through.objects.filter(
            comunicado_id__in=comunicado_ids, organizacion_id__in=org_ids
        ).values_list("comunicado_id", "organizacion_id"):
            organizaciones.setdefault(comunicado_id, set()).add(org_id)
    return comedores, organizaciones


def _lecturas_por_comunicado(*, user, comedor_ids, comunicado_ids):
    """Lecturas del usuario en el mismo orden que el prefetch del listado."""
    lecturas = {}
    for comunicado_id, comedor_id, visto in (
        LecturaMensajePWA.objects.filter(
            user=user,
            comedor_id__in=comedor_ids,
            comunicado_id__in=comunicado_ids,
        )
        .order_by("-fecha_visto", "-id")
        .values_list("comunicado_id", "comedor_id", "visto")
    ):
        lecturas.setdefault(comunicado_id, []).append((comedor_id, visto))
    return lecturas


def _items_de_comunicado(comunicado, contexto):
    """(espacio, item) como lo serializa `MensajeEspacioPWASerializer` en cada
    espacio donde el comunicado es visible."""
    comedor_ids = contexto["comedor_ids"]
    seccion = _seccion_mensaje(comunicado.subtipo)
    # "Para todos" sólo aplica a comunicados de espacios, como en el listado.
    if seccion == "general" or (
        seccion == "espacio" and comunicado.para_todos_comedores
    ):
        destinos = comedor_ids
    elif seccion == "organizacion":
        orgs = contexto["destinos_organizaciones"].get(comunicado.id, set())
        destinos = [
            cid for cid in comedor_ids if contexto["org_by_comedor"].get(cid) in orgs
        ]
    else:
        destinos = sorted(contexto["destinos_comedores"].get(comunicado.id, set()))
    lecturas = contexto["lecturas"].get(comunicado.id, [])
    accion = parse_accion_mensaje(comunicado.cuerpo)
    for comedor_id in destinos:
        if seccion == "espacio":
            # Los mensajes de espacio se leen por espacio; el resto, una vez.
            visto = next((v for cid, v in lecturas if cid == comedor_id), False)
        else:
            visto = lecturas[0][1] if lecturas else False
        yield comedor_id, {
            "id": comunicado.id,
            "seccion": seccion,
            "visto": bool(visto),
            "accion": accion,
        }


def build_unread_summaries_by_espacio(*, user, comedor_ids) -> dict[int, dict]:
    """Resumen de no leídos de varios espacios con una cantidad fija de queries.

    Devuelve, por espacio, lo mismo que `build_mensaje_espacio_summary` sobre el
    listado de `list_mensajes_for_espacio`. `comedor_ids` debe ser el alcance
    completo del usuario (`get_accessible_comedor_ids`).
    """
    comedor_ids = sorted(set(comedor_ids))
    if not comedor_ids:
        return {}
    org_by_comedor = dict(
        Comedor.objects.filter(pk__in=comedor_ids).values_list("id", "organizacion_id")
    )
    user_org_ids = _get_user_organizacion_access_ids(user)
    org_ids = {
        org_id
        for org_id in org_by_comedor.values()
        if org_id and org_id in user_org_ids
    }
    comunicados = _visible_messages_for_espacios(
        comedor_ids=comedor_ids, user=user, org_ids=org_ids
    )
    comunicado_ids = [comunicado.id for comunicado in comunicados]
    destinos_comedores, destinos_organizaciones = _destinos_por_comunicado(
        comunicado_ids=comunicado_ids, comedor_ids=comedor_ids, org_ids=org_ids
    )
    lecturas = _lecturas_por_comunicado(
        user=user, comedor_ids=comedor_ids, comunicado_ids=comunicado_ids
    )

    contexto = {
        "comedor_ids": comedor_ids,
        "org_by_comedor": org_by_comedor,
        "destinos_comedores": destinos_comedores,
        "destinos_organizaciones": destinos_organizaciones,
        "lecturas": lecturas,
    }
    items_by_comedor = {comedor_id: [] for comedor_id in comedor_ids}
    for comunicado in comunicados:
        for comedor_id, item in _items_de_comunicado(comunicado, contexto):
            items_by_comedor[comedor_id].append(item)
    return {
        comedor_id: build_mensaje_espacio_summary(items)
        for comedor_id, items in items_by_comedor.items()
    }


def get_mensaje_for_espacio(*, comedor_id: int, comunicado_id: int, user) -> Comunicado:
    _assert_user_has_comedor_access(user=user, comedor_id=comedor_id)
    comunicado = next(
        (
            item
            for item in list_mensajes_for_espacio(comedor_id=comedor_id, user=user)
            if item.pk == comunicado_id
        ),
        None,
    )
    if not comunicado:
        raise Http404("Mensaje no encontrado.")
    return comunicado


def _snapshot_lectura(lectura: LecturaMensajePWA) -> dict:
    return {
        "id": lectura.id,
        "comunicado_id": lectura.comunicado_id,
        "comedor_id": lectura.comedor_id,
        "user_id": lectura.user_id,
        "visto": lectura.visto,
        "fecha_visto": lectura.fecha_visto,
    }


def _get_comedor_ids_para_lectura_organizacion(*, comunicado, actor) -> list[int]:
    organizacion_ids = set(comunicado.organizaciones.values_list("id", flat=True))
    organizacion_ids &= _get_user_organizacion_access_ids(actor)
    if not organizacion_ids:
        return []
    return list(
        Comedor.objects.filter(
            id__in=get_accessible_comedor_ids(actor),
            organizacion_id__in=organizacion_ids,
        ).values_list("id", flat=True)
    )


@transaction.atomic
def marcar_mensaje_como_visto(*, comedor_id: int, comunicado_id: int, actor):
    comunicado = get_mensaje_for_espacio(
        comedor_id=comedor_id,
        comunicado_id=comunicado_id,
        user=actor,
    )
    now = timezone.now()

    if comunicado.subtipo in (
        SubtipoComunicado.INSTITUCIONAL,
        SubtipoComunicado.ORGANIZACIONES,
    ):
        lecturas = []
        first_lectura = None
        if comunicado.subtipo == SubtipoComunicado.INSTITUCIONAL:
            lectura_comedor_ids = get_accessible_comedor_ids(actor)
        else:
            lectura_comedor_ids = _get_comedor_ids_para_lectura_organizacion(
                comunicado=comunicado,
                actor=actor,
            )
        for accessible_comedor_id in lectura_comedor_ids:
            lectura, created = LecturaMensajePWA.objects.get_or_create(
                comunicado=comunicado,
                comedor_id=accessible_comedor_id,
                user=actor,
                defaults={
                    "visto": True,
                    "fecha_visto": now,
                },
            )
            snapshot_antes = None if created else _snapshot_lectura(lectura)
            if not lectura.visto or not lectura.fecha_visto:
                lectura.visto = True
                lectura.fecha_visto = now
                lectura.save(
                    update_fields=["visto", "fecha_visto", "fecha_actualizacion"]
                )

            if created or not snapshot_antes or snapshot_antes["visto"] is False:
                registrar_evento_operacion(
                    actor=actor,
                    comedor_id=accessible_comedor_id,
                    entidad="mensaje_lectura",
                    entidad_id=lectura.id,
                    accion="create" if created else "update",
                    snapshot_antes=snapshot_antes,
                    snapshot_despues=_snapshot_lectura(lectura),
                    metadata={
                        "comunicado_id": comunicado.id,
                        "origen": "comunicados",
                    },
                )
            if first_lectura is None:
                first_lectura = lectura
            lecturas.append(lectura)
        comunicado.lecturas_pwa_usuario_espacio = lecturas
        return comunicado, first_lectura

    lectura, created = LecturaMensajePWA.objects.get_or_create(
        comunicado=comunicado,
        comedor_id=comedor_id,
        user=actor,
        defaults={
            "visto": True,
            "fecha_visto": now,
        },
    )
    snapshot_antes = None if created else _snapshot_lectura(lectura)
    if not lectura.visto or not lectura.fecha_visto:
        lectura.visto = True
        lectura.fecha_visto = now
        lectura.save(update_fields=["visto", "fecha_visto", "fecha_actualizacion"])

    if created or not snapshot_antes or snapshot_antes["visto"] is False:
        registrar_evento_operacion(
            actor=actor,
            comedor_id=comedor_id,
            entidad="mensaje_lectura",
            entidad_id=lectura.id,
            accion="create" if created else "update",
            snapshot_antes=snapshot_antes,
            snapshot_despues=_snapshot_lectura(lectura),
            metadata={
                "comunicado_id": comunicado.id,
                "origen": "comunicados",
            },
        )

    comunicado.lecturas_pwa_usuario_espacio = [lectura]
    return comunicado, lectura
