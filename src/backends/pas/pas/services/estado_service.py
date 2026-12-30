from django.db import transaction

from pas.models import PasHistorialEstado


@transaction.atomic
def aplicar_cambio_estado(
    persona, estado_nuevo, avisos_nuevos, usuario=None, observacion=""
):
    """Reemplaza estado y avisos del titular y registra el historial."""

    estado_anterior = persona.estado
    avisos_anteriores = list(persona.avisos.all())
    avisos_nuevos = list(avisos_nuevos)

    persona.estado = estado_nuevo
    persona.save(update_fields=["estado", "fecha_actualizacion"])
    persona.avisos.set(avisos_nuevos)

    historial = PasHistorialEstado.objects.create(
        persona=persona,
        estado_anterior=estado_anterior,
        estado_nuevo=estado_nuevo,
        usuario=usuario,
        observacion=observacion[:255],
    )
    historial.avisos_anteriores.set(avisos_anteriores)
    historial.avisos_nuevos.set(avisos_nuevos)
    return persona
