"""Servicio para gestión de asignaciones de técnicos."""

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import transaction

from celiaquia import novedades
from celiaquia.models import TipoNovedad
from celiaquia.models import Expediente, AsignacionTecnico
from celiaquia.services.comentarios_service import ComentariosService

User = get_user_model()


class AsignacionService:
    """Servicio para gestionar asignaciones de técnicos a expedientes."""

    @staticmethod
    def bloquear_expediente(expediente):
        # Todas las altas y bajas toman el mismo lock antes de contar o escribir.
        return Expediente.objects.select_for_update().get(pk=expediente.pk)

    @staticmethod
    @transaction.atomic
    def asignar_tecnico(
        expediente: Expediente, tecnico: User, usuario_asignador: User = None
    ):
        """Agrega o reactiva al técnico sin desplazar al resto del equipo."""
        from celiaquia.services.expediente_service import (
            ESTADOS_PARA_ASIGNAR_TECNICO,
            _set_estado,
            exigir_estado,
        )

        expediente = AsignacionService.bloquear_expediente(expediente)
        exigir_estado(expediente, ESTADOS_PARA_ASIGNAR_TECNICO, "asignar un técnico")
        asignacion, creada = AsignacionTecnico.all_objects.get_or_create(
            expediente=expediente, tecnico=tecnico
        )
        activada = creada or asignacion.is_deleted or not asignacion.activa
        if not creada:
            if asignacion.is_deleted:
                asignacion.restore(user=usuario_asignador, cascade=False)
            if not asignacion.activa:
                asignacion.activa = True
                asignacion.save(update_fields=["activa"])

        if expediente.estado.nombre != "ASIGNADO":
            _set_estado(expediente, "ASIGNADO", usuario_asignador)

        if activada:
            novedades.registrar(
                expediente.pk, TipoNovedad.ASIGNADO, destinatario_id=tecnico.pk
            )
        return asignacion

    @staticmethod
    @transaction.atomic
    def desasignar_tecnico(
        expediente: Expediente, tecnico_id: int, *, preview=False, usuario=None
    ):
        """Desactiva solo la asignación indicada; conserva el último técnico."""
        expediente = AsignacionService.bloquear_expediente(expediente)
        asignaciones_activas = AsignacionTecnico.objects.select_for_update().filter(
            expediente=expediente, activa=True
        )
        asignacion = asignaciones_activas.get(tecnico_id=tecnico_id)
        if not asignaciones_activas.exclude(pk=asignacion.pk).exists():
            raise ValidationError("El expediente debe conservar al menos un técnico.")
        if not preview:
            asignacion.activa = False
            asignacion.save(update_fields=["activa"])
            if usuario is not None:
                for legajo in expediente.expediente_ciudadanos.all():
                    ComentariosService.agregar_comentario(
                        legajo=legajo,
                        tipo_comentario="OBSERVACION_GENERAL",
                        comentario=f"Técnico {asignacion.tecnico.username} desasignado del expediente",
                        usuario=usuario,
                    )
        return asignacion

    @staticmethod
    def obtener_expedientes_asignados(tecnico: User):
        """Obtiene todos los expedientes activamente asignados a un técnico."""
        asignaciones = AsignacionTecnico.objects.filter(
            tecnico=tecnico, activa=True
        ).select_related("expediente")

        return [asignacion.expediente for asignacion in asignaciones]

    @staticmethod
    def obtener_historial_asignaciones(expediente: Expediente):
        """Obtiene el historial completo de asignaciones de un expediente."""
        return (
            AsignacionTecnico.objects.filter(expediente=expediente)
            .select_related("tecnico")
            .order_by("-fecha_asignacion")
        )
