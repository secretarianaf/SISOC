"""Servicio de subsanaciones (Fase 2).

La provincia responde una subsanación adjuntando uno o varios archivos. La
documentación corregida se incorpora como evidencia nueva (`SubsanacionArchivo`)
SIN reemplazar los archivos originales del legajo (archivo1/2/3), preservando la
trazabilidad histórica.

Ese mismo modelo guarda la documentación complementaria que Nación adjunta al
solicitar la subsanación (issue #2523); las distingue `SubsanacionArchivo.origen`.
Toda lectura que pregunte "¿ya respondió la Provincia?" tiene que filtrar por
origen: ver `tiene_evidencia`.
"""

import logging

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from celiaquia import novedades
from celiaquia.models import TipoNovedad
from celiaquia.models import (
    ExpedienteCiudadano,
    OrigenArchivoSubsanacion,
    RevisionTecnico,
    Subsanacion,
    SubsanacionArchivo,
    SubsanacionEstado,
    SubsanacionObservacion,
)
from celiaquia.services.comentarios_service import ComentariosService
from celiaquia.validators import (
    validar_archivos_complementarios,
    validar_documento,
)

logger = logging.getLogger("django")


class SubsanacionService:
    @staticmethod
    def es_tecnica_vigente(legajo, subsanacion):
        enviada = legajo.subsanacion_enviada_en
        return subsanacion is not None and (
            enviada is None or subsanacion.solicitada_en > enviada
        )

    @staticmethod
    def renaper_pendiente(legajo):
        return legajo.estado_validacion_renaper == 3 and not (
            legajo.subsanacion_renaper_comentario or legajo.subsanacion_renaper_archivo
        )

    @staticmethod
    def puede_responder_renaper(usuario, legajo):
        """Mismo permiso y alcance territorial que la vista nativa."""
        from django.core.exceptions import PermissionDenied

        from celiaquia.permissions import (
            can_confirm_subsanacion,
            exigir_expediente_modificable,
        )

        try:
            exigir_expediente_modificable(usuario, legajo.expediente)
            can_confirm_subsanacion(usuario, legajo.expediente)
        except PermissionDenied:
            return False
        return (
            legajo.estado_validacion_renaper == 3
            and legajo.revision_tecnico == RevisionTecnico.SUBSANAR
        )

    @staticmethod
    @transaction.atomic
    def responder_renaper(legajo, *, comentario, archivo=None, usuario=None):
        """Guarda la respuesta RENAPER sin completar una subsanación técnica."""
        from django.core.exceptions import ValidationError

        from celiaquia import novedades
        from celiaquia.models import TipoNovedad
        from celiaquia.permissions import (
            can_confirm_subsanacion,
            exigir_expediente_modificable,
        )

        exigir_expediente_modificable(usuario, legajo.expediente)
        can_confirm_subsanacion(usuario, legajo.expediente)
        if (
            legajo.estado_validacion_renaper != 3
            or legajo.revision_tecnico != RevisionTecnico.SUBSANAR
        ):
            raise ValidationError("El legajo no está en estado de subsanación")
        comentario = (comentario or "").strip()
        if not comentario:
            raise ValidationError("El comentario es obligatorio")
        if archivo:
            validar_documento(archivo)

        legajo.subsanacion_renaper_comentario = comentario
        # Una respuesta RENAPER es independiente: una técnica activa continúa
        # pendiente. Sin pedido técnico activo, la revisión técnica se completa.
        if SubsanacionService.subsanacion_activa(legajo) is None:
            legajo.revision_tecnico = RevisionTecnico.SUBSANADO
        campos = ["subsanacion_renaper_comentario", "revision_tecnico", "modificado_en"]
        if archivo:
            legajo.subsanacion_renaper_archivo = archivo
            campos.append("subsanacion_renaper_archivo")
        legajo.save(update_fields=campos)
        novedades.registrar(legajo.expediente_id, TipoNovedad.SUBSANACION_RESPONDIDA)
        return legajo

    @staticmethod
    def subsanacion_activa(legajo: ExpedienteCiudadano):
        """Devuelve la subsanación del ciclo actual del legajo (la más reciente),
        ya sea que esté pendiente de respuesta o ya respondida pero aún no
        confirmada. None si el legajo no tiene subsanaciones."""
        ultima = legajo.subsanaciones.order_by("-solicitada_en", "-pk").first()
        return ultima if SubsanacionService.es_tecnica_vigente(legajo, ultima) else None

    @staticmethod
    def tiene_evidencia(legajo: ExpedienteCiudadano) -> bool:
        """True si la subsanación activa del legajo tiene evidencia de respuesta.

        Cuenta como evidencia un archivo nuevo (SubsanacionArchivo) del flujo
        actual o, por compatibilidad con subsanaciones en curso al momento del
        despliegue, una respuesta del flujo anterior (SubsanacionRespuesta)
        registrada durante el ciclo actual.

        **Solo cuentan los archivos cargados por la Provincia.** La misma
        relación guarda la documentación complementaria que adjunta Nación al
        pedir la subsanación (issue #2523), y esa no es una respuesta: sin el
        filtro, pedir subsanación con documentación adjunta habilitaría el
        confirmar de la Provincia sin que haya subido nada."""
        subsanacion = SubsanacionService.subsanacion_activa(legajo)
        if subsanacion is None:
            return False
        if subsanacion.archivos.filter(
            origen=OrigenArchivoSubsanacion.PROVINCIA
        ).exists():
            return True
        # Compatibilidad hacia atrás: respuesta cargada por el flujo previo
        # (reemplazo de archivos) dentro del ciclo de subsanación vigente.
        return legajo.subsanaciones_respuestas.filter(
            creado_en__gte=subsanacion.solicitada_en
        ).exists()

    @staticmethod
    def legajos_para_confirmar(expediente):
        pedidos = Subsanacion.objects.filter(legajo_id=OuterRef("pk"))
        vigente = pedidos.filter(solicitada_en__gt=OuterRef("subsanacion_enviada_en"))
        return expediente.expediente_ciudadanos.filter(
            ~Q(estado_validacion_renaper=3)
            | Q(Exists(pedidos), subsanacion_enviada_en__isnull=True)
            | Q(Exists(vigente)),
            revision_tecnico=RevisionTecnico.SUBSANAR,
        )

    @staticmethod
    def legajos_sin_evidencia(expediente):
        """Pedidos técnicos sin respuesta; excluye RENAPER sin pedido técnico."""
        legajos = SubsanacionService.legajos_para_confirmar(expediente).select_related(
            "ciudadano"
        )
        return [
            legajo
            for legajo in legajos
            if not SubsanacionService.tiene_evidencia(legajo)
        ]

    @staticmethod
    def exigir_puede_confirmar(legajo) -> None:
        """Guard previo a pasar un legajo de SUBSANAR a SUBSANADO.

        Vivia dentro de `ExpedienteConfirmSubsanacionView`. Se extrae para que
        la API aplique lo mismo: confirmar sin evidencia dejaria al tecnico
        aprobando un legajo que nadie corrigio.
        """

        from celiaquia.models import RevisionTecnico

        if legajo.revision_tecnico != RevisionTecnico.SUBSANAR:
            raise ValidationError("El legajo no tiene una subsanación pendiente.")
        if (
            legajo.estado_validacion_renaper == 3
            and not SubsanacionService.subsanacion_activa(legajo)
        ):
            raise ValidationError("El legajo tiene una subsanación Renaper pendiente.")
        if not legajo.archivo2 or not legajo.archivo3:
            raise ValidationError(
                "El legajo no tiene los archivos obligatorios (archivo2 y archivo3)."
            )
        if not SubsanacionService.tiene_evidencia(legajo):
            raise ValidationError(
                "Debés adjuntar al menos un archivo de subsanación antes de confirmar."
            )

    @staticmethod
    @transaction.atomic
    def confirmar(legajo, usuario):
        """Pasa el legajo a SUBSANADO, que es lo que habilita volver a evaluarlo."""

        from celiaquia.models import RevisionTecnico

        SubsanacionService.exigir_puede_confirmar(legajo)
        if not SubsanacionService.renaper_pendiente(legajo):
            legajo.revision_tecnico = RevisionTecnico.SUBSANADO
        legajo.modificado_en = timezone.now()
        legajo.subsanacion_enviada_en = timezone.now()
        legajo.subsanacion_usuario = usuario
        legajo.save()
        novedades.registrar(legajo.expediente_id, TipoNovedad.SUBSANACION_RESPONDIDA)
        logger.info(
            "Subsanacion confirmada - Legajo: %s, Usuario: %s",
            legajo.pk,
            getattr(usuario, "id", None),
        )
        return legajo

    @staticmethod
    def exigir_puede_responder(legajo: ExpedienteCiudadano) -> None:
        """Guard previo a responder una subsanacion.

        Vivia en `SubsanacionRespuestaUploadView`. Se extrae para que la API y
        la pantalla rechacen exactamente los mismos casos: sin esto, un legajo
        con subsanacion Renaper pendiente podria responderse por la API y no por
        la pantalla.
        """

        from celiaquia.models import RevisionTecnico

        if legajo.revision_tecnico != RevisionTecnico.SUBSANAR:
            raise ValidationError("El legajo no tiene una subsanación técnica activa.")
        if (
            legajo.estado_validacion_renaper == 3
            and not SubsanacionService.subsanacion_activa(legajo)
        ):
            raise ValidationError("El legajo tiene una subsanación Renaper pendiente.")

    @staticmethod
    def adjuntar_documentacion_complementaria(subsanacion, archivos, usuario=None):
        """Documentación complementaria que Nación adjunta al pedir la subsanación.

        A diferencia de las observaciones, no cuelga de una observación puntual:
        acompaña a la solicitud entera (issue #2523). Es opcional — sin archivos
        no hace nada y devuelve lista vacía, para no bloquear la acción.

        Valida el lote antes de escribir. Se espera que el llamador la invoque
        dentro de la transacción que cambia el estado del legajo, para que la
        subsanación y su documentación entren o no entren juntas.
        """
        archivos = validar_archivos_complementarios(archivos)
        if not archivos:
            return []

        creados = [
            SubsanacionArchivo.objects.create(
                subsanacion=subsanacion,
                archivo=archivo,
                usuario=usuario,
                origen=OrigenArchivoSubsanacion.NACION,
            )
            for archivo in archivos
        ]

        logger.info(
            "Documentación complementaria adjuntada a subsanación %s por user=%s: "
            "%s archivo(s).",
            subsanacion.pk,
            getattr(usuario, "id", None),
            len(creados),
        )
        return creados

    @staticmethod
    @transaction.atomic
    def responder(
        legajo: ExpedienteCiudadano,
        archivos,
        usuario=None,
        descripcion: str = "",
        observacion_id=None,
    ):
        """Registra la respuesta de la provincia a la subsanación activa del
        legajo: crea un SubsanacionArchivo por cada archivo adjunto (evidencia
        nueva) y marca la subsanación como RESPONDIDA. No modifica los archivos
        originales del legajo."""
        archivos = [a for a in (archivos or []) if a]
        if not archivos:
            raise ValidationError("Debés adjuntar al menos un archivo.")
        for archivo in archivos:
            validar_documento(archivo)

        subsanacion = SubsanacionService.subsanacion_activa(legajo)
        if subsanacion is None:
            raise ValidationError(
                "El legajo no tiene una subsanación activa para responder."
            )

        observacion = None
        if observacion_id:
            observacion = SubsanacionObservacion.objects.filter(
                pk=observacion_id, subsanacion=subsanacion
            ).first()
            if observacion is None:
                raise ValidationError(
                    "La observación seleccionada no pertenece a la subsanación activa."
                )

        descripcion = (descripcion or "").strip()[:255]
        creados = [
            SubsanacionArchivo.objects.create(
                subsanacion=subsanacion,
                observacion=observacion,
                archivo=archivo,
                descripcion=descripcion,
                usuario=usuario,
                origen=OrigenArchivoSubsanacion.PROVINCIA,
            )
            for archivo in archivos
        ]

        subsanacion.estado = SubsanacionEstado.RESPONDIDA
        subsanacion.respondida_por = usuario
        subsanacion.respondida_en = timezone.now()
        subsanacion.save(update_fields=["estado", "respondida_por", "respondida_en"])

        comentario = f"La provincia adjuntó {len(creados)} archivo(s) de subsanación."
        if descripcion:
            comentario = f"{comentario} {descripcion}"
        try:
            ComentariosService.agregar_subsanacion_respuesta(
                legajo=legajo,
                respuesta=comentario,
                usuario=usuario,
                archivo_adjunto=creados[0].archivo if creados else None,
            )
        except Exception as exc:  # pragma: no cover - traza no crítica
            logger.warning(
                "No se pudo registrar el comentario de respuesta de subsanación "
                "para legajo %s: %s",
                legajo.pk,
                exc,
            )

        logger.info(
            "Subsanación %s respondida por user=%s con %s archivo(s) (legajo=%s).",
            subsanacion.pk,
            getattr(usuario, "id", None),
            len(creados),
            legajo.pk,
        )
        return subsanacion
