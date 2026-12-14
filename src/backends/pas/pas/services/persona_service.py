from django.db import transaction
from django.db.models import Q

from core.services.advanced_filters import AdvancedFilterEngine
from pas.models import PasDeclaracionJurada, PasHistorialEstado, PasPersona
from pas.services.estado_service import aplicar_cambio_estado
from pas.services.filter_config import (
    CHOICE_OPS,
    FIELD_MAP,
    FIELD_TYPES,
    NUM_OPS,
    TEXT_OPS,
)
from pas.services.ddjj_service import asegurar_invitacion_vigente
from pas.services.formacion_service import (
    PUNTOS_CURSO_COMPLETO,
    puntos_formacion_por_persona,
)

PAS_ADVANCED_FILTER = AdvancedFilterEngine(
    field_map=FIELD_MAP,
    field_types=FIELD_TYPES,
    allowed_ops={
        "text": TEXT_OPS,
        "number": NUM_OPS,
        "choice": CHOICE_OPS,
    },
)


def get_personas_filtradas(request_or_get):
    queryset = (
        PasPersona.objects.select_related("provincia", "municipio", "estado")
        .prefetch_related("avisos")
        .order_by("apellidos", "nombres", "id")
    )
    params = getattr(request_or_get, "GET", request_or_get)
    query = str(params.get("q") or "").strip()
    estado = str(params.get("estado") or "").strip()

    if query:
        search_filter = (
            Q(apellidos__icontains=query)
            | Q(nombres__icontains=query)
            | Q(cuit__icontains=query)
        )
        if query.isdigit():
            search_filter |= Q(dni=int(query)) | Q(id_persona=int(query))
        queryset = queryset.filter(search_filter)

    if estado:
        queryset = queryset.filter(estado__nombre__iexact=estado)

    return PAS_ADVANCED_FILTER.filter_queryset(queryset, params).distinct()


@transaction.atomic
def registrar_persona(form, usuario=None):
    persona = form.save(commit=False)
    persona.estado = form.cleaned_data["estado"]
    persona.save()
    form.save_m2m()
    persona.avisos.set(form.cleaned_data["avisos"])

    historial = PasHistorialEstado.objects.create(
        persona=persona,
        estado_anterior=None,
        estado_nuevo=persona.estado,
        usuario=usuario,
    )
    historial.avisos_nuevos.set(form.cleaned_data["avisos"])
    asegurar_invitacion_vigente(persona, usuario=usuario)
    return persona


def cambiar_estado(persona, form, usuario=None, observacion=""):
    return aplicar_cambio_estado(
        persona,
        form.cleaned_data["estado"],
        form.cleaned_data["avisos"],
        usuario=usuario,
        observacion=observacion,
    )


def etiquetas_pendientes(personas):
    """Chips del padrón por titular: DDJJ sin completar y FCH bajo 100 puntos."""

    personas = list(personas)
    con_ddjj = set(
        PasDeclaracionJurada.objects.filter(
            persona__in=personas, finalizada__isnull=False
        ).values_list("persona_id", flat=True)
    )
    puntos = puntos_formacion_por_persona(personas)
    return {
        persona.pk: {
            "ddjj": persona.pk not in con_ddjj,
            "fch": puntos[persona.pk] < PUNTOS_CURSO_COMPLETO,
        }
        for persona in personas
    }
