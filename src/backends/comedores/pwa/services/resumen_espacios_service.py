"""Estado agregado de los espacios PWA del usuario en una sola consulta (#2998)."""

from comedores.services.capacitaciones_certificados_service import (
    count_capacitaciones_rechazadas_by_comedor,
)
from pwa.services.accesos import get_accessible_comedor_ids
from pwa.services.mensajes_service import build_unread_summaries_by_espacio


def build_resumen_espacios(user) -> list[dict]:
    """Un item por espacio del alcance PWA del usuario, ordenado por id.

    Los contadores coinciden con `GET /api/pwa/espacios/{id}/mensajes/` y con
    los certificados en estado rechazado de `GET /api/comedores/{id}/capacitaciones/`.
    """
    comedor_ids = get_accessible_comedor_ids(user)
    if not comedor_ids:
        return []
    mensajes = build_unread_summaries_by_espacio(user=user, comedor_ids=comedor_ids)
    rechazadas = count_capacitaciones_rechazadas_by_comedor(comedor_ids)
    return [
        {
            "espacio_id": comedor_id,
            "mensajes_no_leidos": mensajes[comedor_id]["unread_count"],
            **mensajes[comedor_id],
            "capacitaciones_rechazadas": rechazadas.get(comedor_id, 0),
        }
        for comedor_id in comedor_ids
    ]
