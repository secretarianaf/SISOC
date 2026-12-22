# pylint: disable=too-many-lines

import calendar
import logging
import os
import subprocess
from datetime import date
from io import BytesIO

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Case, Exists, F, Max, OuterRef, Q, When
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from pypdf import PdfReader, PdfWriter
from pypdf.errors import PdfReadError, PdfStreamError

from comunicados.models import (
    Comunicado,
    EstadoComunicado,
    SubtipoComunicado,
    TipoComunicado,
)
from comedores.models import Comedor
from comedores.territoriales_pnud import etiqueta_territorial
from iam.services import user_has_permission_code
from organizaciones.models import Organizacion, ProyectoOrganizacion
from pwa.services.mensajes_service import MOBILE_RENDICION_PERMISSION_CODE
from pwa.services.push_service import notify_rendicion_revision_push
from rendicioncuentasmensual.models import (
    DocumentacionAdjunta,
    RendicionCuentaMensual,
    SolicitudDocumentoFaltante,
)
from rendicioncuentasmensual.service_helpers import (
    cerrar_archivo_seguro,
    convertir_documento_office_a_pdf,
    construir_documentacion_para_detalle,
    generar_pdf_desde_imagen,
    generar_pdf_placeholder,
    generar_pdf_portada_previsualizacion,
    leer_pdf_documento,
)

logger = logging.getLogger("django")


def _crear_lector_pdf_documento(documento, extension):
    if extension == ".pdf":
        return leer_pdf_documento(documento.archivo)
    if extension in {".png", ".jpg", ".jpeg", ".jfif", ".bmp", ".gif", ".webp"}:
        pdf_bytes = generar_pdf_desde_imagen(documento.archivo, documento.nombre)
    elif extension in {".doc", ".docx", ".xls", ".xlsx"}:
        try:
            pdf_bytes = convertir_documento_office_a_pdf(documento.archivo, extension)
        except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
            logger.exception(
                "No se pudo convertir el documento %s a PDF: %s",
                documento.id,
                exc,
            )
            pdf_bytes = generar_pdf_placeholder(documento.nombre)
    else:
        pdf_bytes = generar_pdf_placeholder(documento.nombre)
    return PdfReader(BytesIO(pdf_bytes))


def inferir_linea_programatica(comedor, proyecto=None):
    if proyecto is not None:
        es_amba = any(
            str(valor or "").strip().upper().startswith("AMBA")
            for valor in (proyecto.codigo, proyecto.nombre)
        )
        return (
            DocumentacionAdjunta.LINEA_SECOS
            if es_amba
            else DocumentacionAdjunta.LINEA_TRADICIONAL
        )
    programa_id = getattr(comedor, "programa_id", None)
    # IDs de programa: 3 = Abordaje Comunitario SECOS, 4 = Abordaje Comunitario Tradicional
    if programa_id == 3:
        return DocumentacionAdjunta.LINEA_SECOS
    if programa_id == 4:
        return DocumentacionAdjunta.LINEA_TRADICIONAL
    programa_nombre = str(
        getattr(getattr(comedor, "programa", None), "nombre", "") or ""
    )
    if "secos" in programa_nombre.lower():
        return DocumentacionAdjunta.LINEA_SECOS
    return DocumentacionAdjunta.LINEA_TRADICIONAL


def periodo_fin_maximo(periodo_inicio, linea_programatica):
    linea = DocumentacionAdjunta.normalizar_linea_programatica(linea_programatica)
    meses_extra = 2 if linea == DocumentacionAdjunta.LINEA_SECOS else 0
    indice_mes = periodo_inicio.month - 1 + meses_extra
    anio = periodo_inicio.year + indice_mes // 12
    mes = indice_mes % 12 + 1
    ultimo_dia = calendar.monthrange(anio, mes)[1]
    return periodo_inicio.replace(year=anio, month=mes, day=ultimo_dia)


class PresentacionRendicionNoHabilitada(Exception):
    """La rendición ya no está disponible para presentación móvil."""


class RendicionCuentaMensualService:  # pylint: disable=too-many-public-methods
    CONVENIOS_VALIDOS = ("P01", "P02", "P03")
    NUMERO_RENDICION_MIN = 1
    NUMERO_RENDICION_MAX = 6
    PDF_MODO_PREVISUALIZACION = "previsualizacion"
    PDF_MODO_FINAL = "final"
    MOBILE_MESSAGE_ACTION_PREFIX = "[SISOC_ACCION]"
    MOBILE_MESSAGE_ACTION_SUFFIX = "[/SISOC_ACCION]"
    CATEGORIAS_CON_HISTORIAL_SUBSANACION = {
        DocumentacionAdjunta.CATEGORIA_COMPROBANTES,
        DocumentacionAdjunta.CATEGORIA_COMPROBANTES_ALIMENTARIO,
        DocumentacionAdjunta.CATEGORIA_COMPROBANTES_SIPH,
        DocumentacionAdjunta.CATEGORIA_OTROS,
        DocumentacionAdjunta.CATEGORIA_PLANILLA_SEGUROS,
    }
    PERMISOS_POR_ETAPA = {
        RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION: (
            "rendicioncuentasmensual.manage_territorial_stage"
        ),
        RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA: (
            "rendicioncuentasmensual.manage_auditoria_review_stage"
        ),
        RendicionCuentaMensual.ETAPA_AUDITORIA: (
            "rendicioncuentasmensual.manage_auditoria_stage"
        ),
        RendicionCuentaMensual.ETAPA_REGULARIZACION: (
            "rendicioncuentasmensual.manage_regularizacion_stage"
        ),
    }

    @staticmethod
    def permiso_de_etapa(etapa_proceso) -> str | None:
        return RendicionCuentaMensualService.PERMISOS_POR_ETAPA.get(etapa_proceso)

    @staticmethod
    def usuario_gestiona_etapa_vigente(user, rendicion) -> bool:
        permiso = RendicionCuentaMensualService.permiso_de_etapa(
            rendicion.etapa_proceso
        )
        return bool(permiso and user_has_permission_code(user, permiso))

    @staticmethod
    def registrar_visualizacion_documento(*, documento, actor) -> bool:
        rendicion = documento.rendicion_cuenta_mensual
        if not rendicion or not (
            RendicionCuentaMensualService.usuario_gestiona_etapa_vigente(
                actor, rendicion
            )
        ):
            return False

        documento.visualizacion_etapa = rendicion.etapa_proceso
        documento.visualizacion_usuario = actor
        documento.visualizacion_fecha = timezone.now()
        documento.save(
            update_fields=[
                "visualizacion_etapa",
                "visualizacion_usuario",
                "visualizacion_fecha",
            ]
        )
        return True

    @staticmethod
    def resetear_visualizacion_documento(documento) -> None:
        documento.visualizacion_etapa = None
        documento.visualizacion_usuario = None
        documento.visualizacion_fecha = None
        documento.save(
            update_fields=[
                "visualizacion_etapa",
                "visualizacion_usuario",
                "visualizacion_fecha",
            ]
        )

    @staticmethod
    def resetear_visualizaciones_rendicion(rendicion) -> None:
        DocumentacionAdjunta.all_objects.filter(
            rendicion_cuenta_mensual=rendicion
        ).update(
            visualizacion_etapa=None,
            visualizacion_usuario=None,
            visualizacion_fecha=None,
        )

    @staticmethod
    def _obtener_comedores_destino_notificacion(rendicion):
        comedor = getattr(rendicion, "comedor", None)
        proyecto = getattr(rendicion, "proyecto", None)
        proyecto_codigo = (
            getattr(proyecto, "codigo", "")
            or getattr(comedor, "codigo_de_proyecto", "")
            or ""
        ).strip()
        if not proyecto_codigo:
            return [comedor] if comedor else []

        if proyecto:
            return list(
                Comedor.objects.filter(
                    Q(proyecto=proyecto)
                    | Q(
                        organizacion=proyecto.organizacion,
                        codigo_de_proyecto=proyecto.codigo,
                    ),
                    deleted_at__isnull=True,
                )
                .distinct()
                .order_by("nombre", "id")
            )

        filters = {
            "codigo_de_proyecto": proyecto_codigo,
            "deleted_at__isnull": True,
        }
        organizacion_id = getattr(comedor, "organizacion_id", None)
        if organizacion_id:
            filters["organizacion_id"] = organizacion_id
        return list(Comedor.objects.filter(**filters).order_by("nombre", "id"))

    @staticmethod
    def _aplicar_usuario_ultima_modificacion(rendicion, actor):
        if getattr(actor, "is_authenticated", False):
            rendicion.usuario_ultima_modificacion = actor

    @staticmethod
    def _archivar_notificaciones_mobile_rendicion(rendicion):
        if not rendicion or not getattr(rendicion, "id", None):
            return 0
        marker = (
            f"{RendicionCuentaMensualService.MOBILE_MESSAGE_ACTION_PREFIX}"
            f"rendicion_detalle:{rendicion.id}"
            f"{RendicionCuentaMensualService.MOBILE_MESSAGE_ACTION_SUFFIX}"
        )
        return Comunicado.objects.filter(
            tipo=TipoComunicado.EXTERNO,
            subtipo=SubtipoComunicado.COMEDORES,
            estado=EstadoComunicado.PUBLICADO,
            cuerpo__contains=marker,
        ).update(
            estado=EstadoComunicado.ARCHIVADO,
            fecha_publicacion=None,
        )

    @staticmethod
    def _crear_notificacion_mobile_revision_documento(*, documento, actor):
        rendicion = getattr(documento, "rendicion_cuenta_mensual", None)
        if not rendicion or not actor:
            return None
        RendicionCuentaMensualService._archivar_notificaciones_mobile_rendicion(
            rendicion
        )
        if rendicion.estado == RendicionCuentaMensual.ESTADO_FINALIZADA:
            return None
        comedores_destino = (
            RendicionCuentaMensualService._obtener_comedores_destino_notificacion(
                rendicion
            )
        )
        if not comedores_destino:
            return None

        numero_rendicion = getattr(rendicion, "numero_rendicion", None) or rendicion.id
        estado_legible = documento.get_estado_display()
        proyecto_codigo = (
            getattr(getattr(rendicion, "proyecto", None), "codigo", "")
            or getattr(getattr(rendicion, "comedor", None), "codigo_de_proyecto", "")
            or ""
        ).strip()
        convenio = (getattr(rendicion, "convenio", "") or "").strip()
        proyecto_label = proyecto_codigo or "Sin proyecto"
        convenio_label = convenio or "Sin convenio"
        titulo = (
            f"Proyecto {proyecto_label} | Convenio {convenio_label} | "
            f"Rendición {numero_rendicion}: documento {estado_legible.lower()}"
        )

        cuerpo_lineas = [
            (
                "Se actualiz? el estado de un documento de la rendici?n "
                f"{numero_rendicion}."
            ),
            f"Proyecto: {proyecto_label}.",
            f"Convenio: {convenio_label}.",
            f"Documento: {documento.nombre}.",
            f"Estado: {estado_legible}.",
        ]

        if documento.observaciones:
            cuerpo_lineas.append(f"Observaciones: {documento.observaciones}.")

        if rendicion.estado == RendicionCuentaMensual.ESTADO_SUBSANAR:
            cuerpo_lineas.append(
                "La rendición quedó en Presentación a subsanar. "
                "Revisá las observaciones y actualizá la documentación indicada."
            )
        elif rendicion.estado == RendicionCuentaMensual.ESTADO_FINALIZADA:
            cuerpo_lineas.append("La rendición quedó en Presentación finalizada.")
        cuerpo_lineas.append(
            (
                f"{RendicionCuentaMensualService.MOBILE_MESSAGE_ACTION_PREFIX}"
                f"rendicion_detalle:{rendicion.id}"
                f"{RendicionCuentaMensualService.MOBILE_MESSAGE_ACTION_SUFFIX}"
            )
        )

        comunicado = Comunicado.objects.create(
            titulo=titulo,
            cuerpo="\n".join(cuerpo_lineas),
            estado=EstadoComunicado.PUBLICADO,
            tipo=TipoComunicado.EXTERNO,
            subtipo=SubtipoComunicado.COMEDORES,
            para_todos_comedores=False,
            fecha_publicacion=timezone.now(),
            usuario_creador=actor,
            usuario_ultima_modificacion=actor,
        )
        comunicado.comedores.add(*comedores_destino)
        notify_rendicion_revision_push(
            comunicado=comunicado,
            rendicion=rendicion,
            permission_code=MOBILE_RENDICION_PERMISSION_CODE,
            comedor_ids=[comedor_destino.id for comedor_destino in comedores_destino],
        )
        return comunicado

    @staticmethod
    def _get_archivos_adjuntos_data(data):
        return data.get("archivos_adjuntos", data.get("arvhios_adjuntos"))

    @staticmethod
    def _asignar_archivos_adjuntos(rendicion, archivos_adjuntos):
        if archivos_adjuntos is None:
            return

        manager = getattr(rendicion, "archivos_adjuntos", None)
        if hasattr(manager, "set"):
            manager.set(archivos_adjuntos)
            return

        setattr(rendicion, "archivos_adjuntos", archivos_adjuntos)

    @staticmethod
    def _get_project_queryset(comedor, proyecto=None):
        queryset = RendicionCuentaMensual.objects.filter(deleted_at__isnull=True)
        proyecto_explicito = proyecto is not None
        if proyecto is None:
            proyecto = getattr(comedor, "proyecto", None)
        if proyecto is not None:
            if proyecto_explicito:
                return queryset.filter(proyecto=proyecto)
            return queryset.filter(Q(proyecto=proyecto) | Q(comedor=comedor)).distinct()
        proyecto_codigo = (getattr(comedor, "codigo_de_proyecto", "") or "").strip()
        if proyecto_codigo:
            filters = {"comedor__codigo_de_proyecto": proyecto_codigo}
            organizacion_id = getattr(comedor, "organizacion_id", None)
            if organizacion_id:
                filters["comedor__organizacion_id"] = organizacion_id
            return queryset.filter(**filters)
        return queryset.filter(comedor=comedor)

    @staticmethod
    def rendiciones_elegibles_para_acta(rendicion):
        return (
            RendicionCuentaMensualService._get_project_queryset(
                rendicion.comedor, rendicion.proyecto
            )
            .filter(
                linea_programatica=RendicionCuentaMensual.LINEA_TRADICIONAL,
                genera_acta_auditoria=False,
            )
            .exclude(pk=rendicion.pk)
            .select_related("proyecto")
            .order_by("periodo_inicio", "convenio", "numero_rendicion", "pk")
        )

    @staticmethod
    def rendiciones_elegibles_para_auditoria(rendicion):
        """Scope por código y organización, incluyendo rendiciones legadas."""
        proyecto = rendicion.proyecto
        comedor = rendicion.comedor
        codigo = (
            getattr(proyecto, "codigo", None)
            or getattr(comedor, "codigo_de_proyecto", "")
            or ""
        ).strip()
        organizacion_id = getattr(proyecto, "organizacion_id", None) or getattr(
            comedor, "organizacion_id", None
        )
        if (
            not codigo
            or not organizacion_id
            or rendicion.linea_programatica != RendicionCuentaMensual.LINEA_TRADICIONAL
        ):
            return RendicionCuentaMensual.objects.none()
        return (
            RendicionCuentaMensual.objects.filter(
                Q(proyecto__codigo=codigo, proyecto__organizacion_id=organizacion_id)
                | Q(
                    proyecto__isnull=True,
                    comedor__codigo_de_proyecto=codigo,
                    comedor__organizacion_id=organizacion_id,
                ),
                deleted_at__isnull=True,
                linea_programatica=RendicionCuentaMensual.LINEA_TRADICIONAL,
                validada=True,
                genera_acta_auditoria=False,
                fecha_gestion_auditoria__isnull=False,
                etapa_proceso=RendicionCuentaMensual.ETAPA_AUDITORIA,
                subestado_proceso__in=[
                    RendicionCuentaMensual.SUBESTADO_PENDIENTE,
                    RendicionCuentaMensual.SUBESTADO_EN_CURSO,
                ],
            )
            .filter(Q(acta_auditoria="") | Q(acta_auditoria__isnull=True))
            .exclude(pk=rendicion.pk)
            .select_related("proyecto", "comedor__organizacion")
            .order_by("periodo_inicio", "convenio", "numero_rendicion", "pk")
        )

    @staticmethod
    def siguiente_numero_rendicion(
        *, comedor, convenio, proyecto=None, excluir_pk=None
    ):
        queryset = RendicionCuentaMensualService._get_project_queryset(
            comedor, proyecto
        ).filter(convenio=convenio)
        if excluir_pk is not None:
            queryset = queryset.exclude(pk=excluir_pk)
        ultimo_numero = queryset.aggregate(maximo=Max("numero_rendicion"))["maximo"]
        return (ultimo_numero or 0) + 1

    @staticmethod
    def _bloquear_scope_numeracion(comedor, proyecto=None):
        if proyecto is not None:
            return (
                ProyectoOrganizacion.objects.select_for_update()
                .filter(pk=proyecto.pk)
                .first()
            )
        if getattr(comedor, "pk", None):
            return Comedor.objects.select_for_update().filter(pk=comedor.pk).first()
        return None

    @staticmethod
    def _documentos_activos_queryset(rendicion):
        return (
            rendicion.archivos_adjuntos.filter(deleted_at__isnull=True)
            .select_related("visualizacion_usuario")
            .order_by("categoria", "fecha_creacion", "id")
        )

    @staticmethod
    def _documentos_vigentes_queryset(rendicion):
        subsanaciones_activas = DocumentacionAdjunta.objects.filter(
            deleted_at__isnull=True,
            documento_subsanado_id=OuterRef("pk"),
        )
        return (
            RendicionCuentaMensualService._documentos_activos_queryset(rendicion)
            .annotate(tiene_subsanacion_activa=Exists(subsanaciones_activas))
            .filter(tiene_subsanacion_activa=False)
        )

    @staticmethod
    def _sincronizar_flag_documento_adjunto(rendicion):
        tiene_documentos = RendicionCuentaMensualService._documentos_activos_queryset(
            rendicion
        ).exists()
        if rendicion.documento_adjunto != tiene_documentos:
            rendicion.documento_adjunto = tiene_documentos
            rendicion.save(update_fields=["documento_adjunto", "ultima_modificacion"])

    @staticmethod
    def _sincronizar_estado_rendicion_por_documentos(rendicion):
        documentos = list(
            RendicionCuentaMensualService._documentos_vigentes_queryset(rendicion)
        )
        if documentos and all(
            documento.estado == DocumentacionAdjunta.ESTADO_VALIDADO
            for documento in documentos
        ):
            nuevo_estado = RendicionCuentaMensual.ESTADO_REVISION
        elif any(
            documento.estado == DocumentacionAdjunta.ESTADO_SUBSANAR
            for documento in documentos
        ):
            nuevo_estado = RendicionCuentaMensual.ESTADO_SUBSANAR
        else:
            nuevo_estado = RendicionCuentaMensual.ESTADO_REVISION

        if rendicion.estado != nuevo_estado:
            rendicion.estado = nuevo_estado
        if nuevo_estado == RendicionCuentaMensual.ESTADO_SUBSANAR:
            rendicion.subestado_proceso = (
                RendicionCuentaMensual.SUBESTADO_PENDIENTE_CORRECCIONES
            )
        elif rendicion.etapa_proceso in {
            RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION,
            RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA,
        } and rendicion.subestado_proceso in {
            RendicionCuentaMensual.SUBESTADO_PENDIENTE_CORRECCIONES,
            RendicionCuentaMensual.SUBESTADO_SUBSANADO,
        }:
            rendicion.subestado_proceso = RendicionCuentaMensual.SUBESTADO_EN_CURSO
        rendicion.save(
            update_fields=["estado", "subestado_proceso", "ultima_modificacion"]
        )
        if nuevo_estado != RendicionCuentaMensual.ESTADO_SUBSANAR:
            RendicionCuentaMensualService._archivar_notificaciones_mobile_rendicion(
                rendicion
            )
        return rendicion

    @staticmethod
    def validar_datos_generales(  # pylint: disable=too-many-arguments
        *,
        comedor,
        convenio,
        numero_rendicion,
        periodo,
        proyecto=None,
        linea_programatica=None,
        excluir_pk=None,
        numero_actual=None,
    ):
        """Regla única de datos generales para formularios, serializers y views.

        Levanta ``ValidationError`` con los errores agrupados por campo. Cuando
        el número de rendición cambia toma un bloqueo de numeración, así que hay
        que llamarla dentro de una transacción.
        """
        return RendicionCuentaMensualService._validar_numero_y_periodo(
            comedor=comedor,
            convenio=convenio,
            numero_rendicion=numero_rendicion,
            periodo=periodo,
            proyecto=proyecto,
            linea_programatica=linea_programatica,
            excluir_pk=excluir_pk,
            numero_actual=numero_actual,
        )

    @staticmethod
    def _validar_numero_y_periodo(  # pylint: disable=too-many-arguments,too-many-locals,too-many-branches
        *,
        comedor,
        convenio,
        numero_rendicion,
        periodo,
        proyecto=None,
        linea_programatica=None,
        excluir_pk=None,
        numero_actual=None,
    ):
        periodo_inicio, periodo_fin = periodo
        errores = {}

        def agregar_error(campo, mensaje):
            errores.setdefault(campo, []).append(mensaje)

        if convenio not in RendicionCuentaMensualService.CONVENIOS_VALIDOS:
            agregar_error("convenio", "El convenio debe ser P01, P02 o P03.")

        numero_valido = (
            isinstance(numero_rendicion, int)
            and not isinstance(numero_rendicion, bool)
            and RendicionCuentaMensualService.NUMERO_RENDICION_MIN
            <= numero_rendicion
            <= RendicionCuentaMensualService.NUMERO_RENDICION_MAX
        )
        if not numero_valido:
            agregar_error(
                "numero_rendicion",
                "El número de rendición debe estar entre 1 y 6.",
            )

        periodos_validos = isinstance(periodo_inicio, date) and isinstance(
            periodo_fin, date
        )
        if periodos_validos and periodo_inicio > periodo_fin:
            agregar_error(
                "periodo_fin",
                "La fecha de fin debe ser posterior o igual a la fecha de inicio.",
            )

        if periodos_validos:
            fin_maximo = periodo_fin_maximo(periodo_inicio, linea_programatica)
            if periodo_fin > fin_maximo:
                linea = DocumentacionAdjunta.normalizar_linea_programatica(
                    linea_programatica
                )
                if linea == DocumentacionAdjunta.LINEA_SECOS:
                    mensaje = (
                        "Para Abordaje Comunitario - Línea Secos el período puede "
                        "abarcar hasta tres meses: la fecha de fin no puede superar el "
                        f"{fin_maximo.strftime('%d/%m/%Y')}."
                    )
                else:
                    mensaje = "Las fechas deben pertenecer al mismo período mensual."
                agregar_error("periodo_fin", mensaje)

        validar_secuencia = numero_valido and (
            numero_actual is None or numero_rendicion != numero_actual
        )
        if validar_secuencia:
            RendicionCuentaMensualService._bloquear_scope_numeracion(comedor, proyecto)

        queryset = RendicionCuentaMensualService._get_project_queryset(
            comedor, proyecto
        )
        if excluir_pk is not None:
            queryset = queryset.exclude(pk=excluir_pk)

        if periodos_validos:
            ultimo_periodo = (
                queryset.filter(
                    periodo_inicio__isnull=False,
                )
                .order_by("-periodo_inicio")
                .values_list("periodo_inicio", flat=True)
                .first()
            )
            if ultimo_periodo and periodo_inicio < ultimo_periodo:
                agregar_error(
                    "periodo",
                    "No se pueden cargar períodos anteriores a los ya gestionados.",
                )

        if numero_valido:
            if queryset.filter(
                convenio=convenio,
                numero_rendicion=numero_rendicion,
            ).exists():
                agregar_error(
                    "numero_rendicion",
                    "Ya existe una rendición con ese número dentro del mismo convenio.",
                )

            # Una edición histórica sin renumerar no debe validar la secuencia actual.
            if validar_secuencia:
                esperado = RendicionCuentaMensualService.siguiente_numero_rendicion(
                    comedor=comedor,
                    convenio=convenio,
                    proyecto=proyecto,
                    excluir_pk=excluir_pk,
                )
                if esperado > RendicionCuentaMensualService.NUMERO_RENDICION_MAX:
                    agregar_error(
                        "numero_rendicion",
                        "Ya se registraron las 6 rendiciones posibles para este convenio.",
                    )
                elif numero_rendicion != esperado:
                    agregar_error(
                        "numero_rendicion",
                        f"El número de rendición debe ser {esperado}: debe continuar "
                        "la secuencia del convenio dentro del proyecto.",
                    )

        if (
            periodos_validos
            and queryset.filter(
                periodo_inicio__lte=periodo_fin,
                periodo_fin__gte=periodo_inicio,
            ).exists()
        ):
            agregar_error(
                "periodo",
                "El período no puede repetirse ni solaparse dentro del mismo convenio.",
            )

        if errores:
            raise ValidationError(errores)

    @staticmethod
    def _validar_categoria_documental(rendicion, categoria):
        config = DocumentacionAdjunta.get_categoria_config(
            categoria, getattr(rendicion, "linea_programatica", None)
        )
        if not config:
            raise ValidationError(
                {"categoria": "La categoría de documentación es inválida."}
            )

        if (
            not config["multiple"]
            and RendicionCuentaMensualService._documentos_activos_queryset(rendicion)
            .filter(categoria=categoria)
            .exists()
        ):
            raise ValidationError(
                {
                    "categoria": (
                        "Esta categoría admite un único documento activo por rendición."
                    )
                }
            )
        return config

    @staticmethod
    def _obtener_documento_subsanado_para_carga(
        *, rendicion, categoria, documento_subsanado_id
    ):
        documentos_categoria = (
            RendicionCuentaMensualService._documentos_activos_queryset(
                rendicion
            ).filter(categoria=categoria)
        )

        if (
            categoria
            in RendicionCuentaMensualService.CATEGORIAS_CON_HISTORIAL_SUBSANACION
        ):
            if not documento_subsanado_id:
                raise ValidationError(
                    {
                        "detail": (
                            "Debe seleccionar el documento observado que quiere subsanar."
                        )
                    }
                )
            documento = documentos_categoria.filter(id=documento_subsanado_id).first()
            if (
                not documento
                or documento.estado != DocumentacionAdjunta.ESTADO_SUBSANAR
            ):
                raise ValidationError(
                    {
                        "detail": (
                            "El documento seleccionado no está pendiente de subsanación."
                        )
                    }
                )
            if documento.subsanaciones.filter(deleted_at__isnull=True).exists():
                raise ValidationError(
                    {
                        "detail": (
                            "Ese documento ya tiene una subsanación cargada pendiente de revisión."
                        )
                    }
                )
            return documento

        documento = (
            documentos_categoria.filter(estado=DocumentacionAdjunta.ESTADO_SUBSANAR)
            .order_by("fecha_creacion", "id")
            .first()
        )
        if not documento:
            raise ValidationError(
                {
                    "detail": (
                        "No hay un documento observado para reemplazar en esa categoría."
                    )
                }
            )
        return documento

    @staticmethod
    def _validar_carga_documentacion_mobile(
        *, rendicion, categoria, documento_subsanado_id=None
    ):
        config = DocumentacionAdjunta.get_categoria_config(
            categoria, getattr(rendicion, "linea_programatica", None)
        )
        if not config:
            raise ValidationError(
                {"categoria": "La categoría de documentación es inválida."}
            )

        if rendicion.estado == RendicionCuentaMensual.ESTADO_ELABORACION:
            if (
                not config["multiple"]
                and RendicionCuentaMensualService._documentos_activos_queryset(
                    rendicion
                )
                .filter(categoria=categoria)
                .exists()
            ):
                raise ValidationError(
                    {
                        "categoria": (
                            "Esta categoría admite un único documento activo por rendición."
                        )
                    }
                )
            return {"config": config, "documento_subsanado": None}

        if rendicion.estado != RendicionCuentaMensual.ESTADO_SUBSANAR:
            raise ValidationError(
                {
                    "detail": (
                        "La documentación solo puede modificarse en elaboración o durante una subsanación habilitada."
                    )
                }
            )

        documentos_categoria = (
            RendicionCuentaMensualService._documentos_activos_queryset(
                rendicion
            ).filter(categoria=categoria)
        )
        if config["multiple"] and not documento_subsanado_id:
            return {"config": config, "documento_subsanado": None}

        if (
            not documentos_categoria.exists()
            or rendicion.solicitudes_documentos_faltantes.filter(
                categoria=categoria, activa=True
            ).exists()
        ):
            return {"config": config, "documento_subsanado": None}

        documento_subsanado = (
            RendicionCuentaMensualService._obtener_documento_subsanado_para_carga(
                rendicion=rendicion,
                categoria=categoria,
                documento_subsanado_id=documento_subsanado_id,
            )
        )
        return {"config": config, "documento_subsanado": documento_subsanado}

    @staticmethod
    def _validar_rendicion_editable(rendicion):
        if rendicion.estado != RendicionCuentaMensual.ESTADO_ELABORACION:
            raise ValidationError(
                {"detail": ("La documentación solo puede modificarse en elaboración.")}
            )

    @staticmethod
    def obtener_resumen_documentacion(rendicion):
        documentos = list(
            RendicionCuentaMensualService._documentos_activos_queryset(rendicion)
        )
        grouped = {
            item["codigo"]: []
            for item in RendicionCuentaMensualService.obtener_categorias_visibles(
                rendicion, documentos=documentos
            )
        }
        for documento in documentos:
            categoria = documento.categoria
            if categoria == DocumentacionAdjunta.CATEGORIA_COMPROBANTES:
                categoria = DocumentacionAdjunta.CATEGORIA_COMPROBANTES_ALIMENTARIO
            grouped.setdefault(categoria, []).append(documento)
        return grouped

    @staticmethod
    def obtener_categorias_visibles(rendicion, documentos=None):
        if documentos is None:
            documentos = list(
                RendicionCuentaMensualService._documentos_activos_queryset(rendicion)
            )
        return DocumentacionAdjunta.categorias_mobile(
            getattr(rendicion, "linea_programatica", None),
            incluir_codigos={documento.categoria for documento in documentos},
        )

    @staticmethod
    def _construir_documentacion_para_detalle(rendicion, documentos=None):
        if documentos is None:
            documentos = list(
                RendicionCuentaMensualService._documentos_activos_queryset(rendicion)
            )
        return construir_documentacion_para_detalle(
            documentos,
            RendicionCuentaMensualService.obtener_categorias_visibles(
                rendicion, documentos=documentos
            ),
            RendicionCuentaMensualService.CATEGORIAS_CON_HISTORIAL_SUBSANACION,
        )

    @staticmethod
    def obtener_documentacion_para_detalle(rendicion, *, incluir_borradores=False):
        documentos = list(
            RendicionCuentaMensualService._documentos_activos_queryset(rendicion)
        )
        for archivo in documentos:
            if (
                incluir_borradores
                and rendicion.subestado_proceso
                == RendicionCuentaMensual.SUBESTADO_EN_CURSO
                and archivo.revision_etapa == rendicion.etapa_proceso
                and archivo.revision_estado
            ):
                archivo.estado = archivo.revision_estado
                archivo.observaciones = archivo.revision_observaciones
            archivo.visualizacion_confirmada = archivo.visualizacion_confirmada_en(
                rendicion.etapa_proceso
            )
        grouped = RendicionCuentaMensualService._construir_documentacion_para_detalle(
            rendicion, documentos=documentos
        )
        solicitudes_faltantes = {
            solicitud.categoria: solicitud
            for solicitud in rendicion.solicitudes_documentos_faltantes.filter(
                activa=True
            )
        }
        categorias = []
        for categoria in RendicionCuentaMensualService.obtener_categorias_visibles(
            rendicion, documentos=documentos
        ):
            categorias.append(
                {
                    **categoria,
                    "archivos": grouped.get(categoria["codigo"], []),
                    "solicitud_faltante": solicitudes_faltantes.get(
                        categoria["codigo"]
                    ),
                }
            )
        return categorias

    @staticmethod
    def rendicion_esta_completamente_validada(rendicion):
        documentos_vigentes = (
            RendicionCuentaMensualService._documentos_vigentes_queryset(rendicion)
        )
        return (
            documentos_vigentes.exists()
            and not documentos_vigentes.exclude(
                estado=DocumentacionAdjunta.ESTADO_VALIDADO
            ).exists()
        )

    @staticmethod
    def _revision_en_curso(rendicion):
        return (
            rendicion.subestado_proceso == RendicionCuentaMensual.SUBESTADO_EN_CURSO
            and rendicion.etapa_proceso
            in (
                RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION,
                RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA,
            )
        )

    @staticmethod
    def _revision_en_curso_con_todo_validado(rendicion):
        """Documentos vigentes todos validados, contando la selección sin confirmar."""
        documentos = list(
            RendicionCuentaMensualService._documentos_vigentes_queryset(rendicion)
        )
        return bool(documentos) and all(
            (
                documento.revision_estado
                if documento.revision_etapa == rendicion.etapa_proceso
                and documento.revision_estado
                else documento.estado
            )
            == DocumentacionAdjunta.ESTADO_VALIDADO
            for documento in documentos
        )

    @staticmethod
    def modo_descarga_pdf(rendicion):
        """Versión del PDF consolidado disponible, o ``None`` si no hay ninguna.

        Durante una revisión territorial o para carga en curso solo existe la
        previsualización: la versión final se obtiene al finalizar la etapa
        (issue #2728).
        """
        if RendicionCuentaMensualService._revision_en_curso(rendicion):
            if RendicionCuentaMensualService._revision_en_curso_con_todo_validado(
                rendicion
            ):
                return RendicionCuentaMensualService.PDF_MODO_PREVISUALIZACION
            return None
        if RendicionCuentaMensualService.rendicion_esta_completamente_validada(
            rendicion
        ):
            return RendicionCuentaMensualService.PDF_MODO_FINAL
        return None

    @staticmethod
    def obtener_documentos_para_descarga_pdf(rendicion, *, incluir_borradores=False):
        documentos = []
        for (
            categoria
        ) in RendicionCuentaMensualService.obtener_documentacion_para_detalle(
            rendicion, incluir_borradores=incluir_borradores
        ):
            for archivo in categoria["archivos"]:
                if archivo.estado == DocumentacionAdjunta.ESTADO_VALIDADO:
                    documentos.append(archivo)
        return documentos

    @staticmethod
    def _generar_pdf_desde_imagen(archivo, nombre):
        return generar_pdf_desde_imagen(archivo, nombre)

    @staticmethod
    def _generar_pdf_placeholder(nombre):
        return generar_pdf_placeholder(nombre)

    @staticmethod
    def _anexar_documento_pdf(writer, documento, rendicion_id):
        extension = os.path.splitext(documento.archivo.name or "")[1].lower()
        try:
            reader = _crear_lector_pdf_documento(documento, extension)
            for page in reader.pages:
                writer.add_page(page)
        except (PdfReadError, PdfStreamError) as exc:
            logger.warning(
                "No se pudo leer un PDF adjunto para la descarga consolidada.",
                extra={
                    "rendicion_id": rendicion_id,
                    "documento_id": getattr(documento, "id", None),
                },
                exc_info=exc,
            )
            reader = PdfReader(
                BytesIO(
                    RendicionCuentaMensualService._generar_pdf_placeholder(
                        documento.nombre
                    )
                )
            )
            for page in reader.pages:
                writer.add_page(page)
        finally:
            cerrar_archivo_seguro(documento.archivo)

    @staticmethod
    def generar_pdf_descarga_rendicion(rendicion):
        modo = RendicionCuentaMensualService.modo_descarga_pdf(rendicion)
        if modo is None:
            raise ValidationError(
                {
                    "detail": (
                        "La descarga consolidada solo está disponible cuando la rendición está finalizada."
                    )
                }
            )
        es_previsualizacion = (
            modo == RendicionCuentaMensualService.PDF_MODO_PREVISUALIZACION
        )

        writer = PdfWriter()
        documentos = RendicionCuentaMensualService.obtener_documentos_para_descarga_pdf(
            rendicion, incluir_borradores=es_previsualizacion
        )
        if not documentos:
            raise ValidationError(
                {"detail": "La rendición no tiene documentación para descargar."}
            )

        if es_previsualizacion:
            portada = generar_pdf_portada_previsualizacion(
                f"Rendición {rendicion.numero_rendicion or rendicion.id}"
            )
            for page in PdfReader(BytesIO(portada)).pages:
                writer.add_page(page)

        for documento in documentos:
            RendicionCuentaMensualService._anexar_documento_pdf(
                writer, documento, rendicion.id
            )

        output = BytesIO()
        writer.write(output)
        output.seek(0)
        return output

    @staticmethod
    def obtener_scope_proyecto(rendicion):
        comedor = getattr(rendicion, "comedor", None)
        proyecto = getattr(rendicion, "proyecto", None)
        organizacion = getattr(proyecto, "organizacion", None) or (
            getattr(comedor, "organizacion", None) if comedor else None
        )
        proyecto_codigo = (
            getattr(proyecto, "codigo", "")
            or getattr(comedor, "codigo_de_proyecto", "")
            or ""
        ).strip()

        related_comedores = []
        if proyecto:
            related_comedores = list(
                Comedor.objects.filter(
                    Q(proyecto=proyecto)
                    | Q(
                        organizacion=proyecto.organizacion,
                        codigo_de_proyecto=proyecto.codigo,
                    ),
                    deleted_at__isnull=True,
                )
                .distinct()
                .order_by("nombre")
            )
        elif comedor:
            if proyecto_codigo:
                filters = {
                    "codigo_de_proyecto": proyecto_codigo,
                    "deleted_at__isnull": True,
                }
                organizacion_id = getattr(comedor, "organizacion_id", None)
                if organizacion_id:
                    filters["organizacion_id"] = organizacion_id
                related_comedores = list(
                    Comedor.objects.filter(**filters).order_by("nombre")
                )
            else:
                related_comedores = [comedor]

        return {
            "organizacion": organizacion,
            "proyecto_codigo": proyecto_codigo,
            "comedores_relacionados": related_comedores,
        }

    @staticmethod
    def validar_documentacion_obligatoria(rendicion):
        grouped = {}
        for documento in RendicionCuentaMensualService._documentos_vigentes_queryset(
            rendicion
        ):
            grouped.setdefault(documento.categoria, []).append(documento)
        faltantes = []
        for categoria in DocumentacionAdjunta.categorias_mobile(
            getattr(rendicion, "linea_programatica", None)
        ):
            if categoria["required"] and not grouped.get(categoria["codigo"]):
                faltantes.append(categoria["label"])
        if faltantes:
            raise ValidationError(
                {
                    "detail": (
                        "Falta cargar documentación obligatoria: "
                        + ", ".join(faltantes)
                        + "."
                    )
                }
            )

    @staticmethod
    @transaction.atomic
    def crear_rendicion_mobile(*, comedor, data, actor=None):
        proyecto_id = data.get("proyecto_id") or getattr(comedor, "proyecto_id", None)
        proyecto = ProyectoOrganizacion.objects.filter(
            pk=proyecto_id,
            organizacion_id=comedor.organizacion_id,
            activo=True,
        ).first()
        if proyecto_id and not proyecto:
            raise ValidationError(
                {
                    "proyecto_id": "El proyecto seleccionado no pertenece a la organización."
                }
            )
        convenio = (data.get("convenio") or "").strip()
        numero_rendicion = data.get("numero_rendicion")
        periodo_inicio = data.get("periodo_inicio")
        periodo_fin = data.get("periodo_fin")
        observaciones = (data.get("observaciones") or "").strip()
        nombre = (data.get("nombre") or "").strip()
        # La línea del alta se deriva del proyecto, nunca de un selector enviado
        # por el cliente. Para rendiciones legadas sin proyecto se conserva
        # la inferencia por programa del espacio.
        linea_programatica = (
            inferir_linea_programatica(comedor, proyecto)
            if proyecto
            else DocumentacionAdjunta.normalizar_linea_programatica(
                data.get("linea_programatica") or inferir_linea_programatica(comedor)
            )
        )

        RendicionCuentaMensualService._validar_numero_y_periodo(
            comedor=comedor,
            convenio=convenio,
            numero_rendicion=numero_rendicion,
            periodo=(periodo_inicio, periodo_fin),
            proyecto=proyecto,
            linea_programatica=linea_programatica,
        )

        return RendicionCuentaMensual.objects.create(
            comedor=comedor,
            proyecto=proyecto,
            mes=periodo_inicio.month,
            anio=periodo_inicio.year,
            convenio=convenio,
            nombre=nombre or None,
            numero_rendicion=numero_rendicion,
            periodo_inicio=periodo_inicio,
            periodo_fin=periodo_fin,
            linea_programatica=linea_programatica,
            estado=RendicionCuentaMensual.ESTADO_ELABORACION,
            observaciones=observaciones or None,
            documento_adjunto=False,
            usuario_creador=(
                actor if getattr(actor, "is_authenticated", False) else None
            ),
            usuario_ultima_modificacion=(
                actor if getattr(actor, "is_authenticated", False) else None
            ),
        )

    @staticmethod
    @transaction.atomic
    def adjuntar_documentacion_mobile(
        *,
        rendicion,
        categoria,
        documento_data,
        actor=None,
        documento_subsanado_id=None,
    ):
        archivo = documento_data["archivo"]
        nombre = documento_data["nombre"]
        validacion = RendicionCuentaMensualService._validar_carga_documentacion_mobile(
            rendicion=rendicion,
            categoria=categoria,
            documento_subsanado_id=documento_subsanado_id,
        )
        documento_subsanado = validacion["documento_subsanado"]

        if documento_subsanado:
            RendicionCuentaMensualService.resetear_visualizacion_documento(
                documento_subsanado
            )

        if (
            documento_subsanado
            and categoria
            not in RendicionCuentaMensualService.CATEGORIAS_CON_HISTORIAL_SUBSANACION
        ):
            documento_subsanado.delete()

        documento = DocumentacionAdjunta.objects.create(
            nombre=nombre,
            categoria=categoria,
            estado=DocumentacionAdjunta.ESTADO_PRESENTADO,
            archivo=archivo,
            rendicion_cuenta_mensual=rendicion,
            documento_subsanado=documento_subsanado,
            observaciones=(
                documento_subsanado.observaciones if documento_subsanado else None
            ),
        )
        RendicionCuentaMensualService._aplicar_usuario_ultima_modificacion(
            rendicion, actor
        )
        if getattr(actor, "is_authenticated", False):
            rendicion.save(
                update_fields=["usuario_ultima_modificacion", "ultima_modificacion"]
            )
        RendicionCuentaMensualService._sincronizar_flag_documento_adjunto(rendicion)
        SolicitudDocumentoFaltante.objects.filter(
            rendicion=rendicion, categoria=categoria, activa=True
        ).update(activa=False)
        return documento

    @staticmethod
    @transaction.atomic
    def solicitar_documento_faltante(
        *, rendicion, categoria, observaciones, actor=None
    ):
        RendicionCuentaMensualService._validar_categoria_documental(
            rendicion, categoria
        )
        observaciones = (observaciones or "").strip()
        if not observaciones:
            raise ValidationError({"observaciones": "Debe ingresar observaciones."})
        solicitud, _ = SolicitudDocumentoFaltante.objects.update_or_create(
            rendicion=rendicion,
            categoria=categoria,
            activa=True,
            defaults={"observaciones": observaciones, "usuario_creador": actor},
        )
        RendicionCuentaMensualService._aplicar_usuario_ultima_modificacion(
            rendicion, actor
        )
        update_fields = ["ultima_modificacion"]
        if getattr(actor, "is_authenticated", False):
            update_fields.append("usuario_ultima_modificacion")
        rendicion.save(update_fields=update_fields)
        RendicionCuentaMensualService._crear_notificacion_mobile_revision_documento(
            documento=solicitud, actor=actor
        )
        return solicitud

    @staticmethod
    @transaction.atomic
    def eliminar_documentacion_mobile(*, rendicion, documento, actor=None):
        RendicionCuentaMensualService._validar_rendicion_editable(rendicion)
        if documento.rendicion_cuenta_mensual_id != rendicion.id:
            raise ValidationError(
                {"detail": "El documento no pertenece a la rendición."}
            )
        documento.delete()
        RendicionCuentaMensualService._aplicar_usuario_ultima_modificacion(
            rendicion, actor
        )
        if getattr(actor, "is_authenticated", False):
            rendicion.save(
                update_fields=["usuario_ultima_modificacion", "ultima_modificacion"]
            )
        RendicionCuentaMensualService._sincronizar_flag_documento_adjunto(rendicion)

    @staticmethod
    def presentacion_mobile_habilitada(rendicion):
        return rendicion.estado in (
            RendicionCuentaMensual.ESTADO_ELABORACION,
            RendicionCuentaMensual.ESTADO_SUBSANAR,
        )

    @staticmethod
    @transaction.atomic
    def presentar_rendicion_mobile(rendicion, actor=None):
        if not RendicionCuentaMensualService.presentacion_mobile_habilitada(rendicion):
            mensajes = {
                RendicionCuentaMensual.ESTADO_REVISION: (
                    "La rendición ya fue presentada y está en revisión."
                ),
                RendicionCuentaMensual.ESTADO_FINALIZADA: (
                    "La rendición está finalizada y no se puede volver a presentar."
                ),
            }
            raise PresentacionRendicionNoHabilitada(
                mensajes.get(
                    rendicion.estado,
                    "La rendición no se puede presentar en su estado actual.",
                )
            )
        if rendicion.estado == RendicionCuentaMensual.ESTADO_ELABORACION:
            RendicionCuentaMensualService.validar_documentacion_obligatoria(rendicion)
        RendicionCuentaMensualService._sincronizar_flag_documento_adjunto(rendicion)
        documentos_vigentes = list(
            RendicionCuentaMensualService._documentos_vigentes_queryset(rendicion)
        )
        if any(
            documento.estado == DocumentacionAdjunta.ESTADO_SUBSANAR
            for documento in documentos_vigentes
        ):
            raise ValidationError(
                {
                    "detail": (
                        "Todavía hay documentación observada pendiente de subsanar."
                    )
                }
            )
        if (
            isinstance(rendicion, RendicionCuentaMensual)
            and rendicion.solicitudes_documentos_faltantes.filter(activa=True).exists()
        ):
            raise ValidationError(
                {
                    "detail": "Todavía hay documentos faltantes solicitados pendientes de adjuntar."
                }
            )
        rendicion.estado = RendicionCuentaMensual.ESTADO_REVISION
        if rendicion.etapa_proceso in {
            RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION,
            RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA,
        } and rendicion.subestado_proceso == (
            RendicionCuentaMensual.SUBESTADO_PENDIENTE_CORRECCIONES
        ):
            rendicion.subestado_proceso = RendicionCuentaMensual.SUBESTADO_SUBSANADO
        else:
            rendicion.etapa_proceso = (
                RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION
            )
            rendicion.subestado_proceso = RendicionCuentaMensual.SUBESTADO_PENDIENTE
        RendicionCuentaMensualService._aplicar_usuario_ultima_modificacion(
            rendicion, actor
        )
        update_fields = [
            "estado",
            "etapa_proceso",
            "subestado_proceso",
            "ultima_modificacion",
        ]
        if getattr(actor, "is_authenticated", False):
            update_fields.append("usuario_ultima_modificacion")
        rendicion.save(update_fields=update_fields)
        RendicionCuentaMensualService._archivar_notificaciones_mobile_rendicion(
            rendicion
        )
        return rendicion

    @staticmethod
    @transaction.atomic
    def actualizar_estado_documento_revision(
        *, documento, estado, observaciones=None, actor=None
    ):
        if estado not in (
            DocumentacionAdjunta.ESTADO_VALIDADO,
            DocumentacionAdjunta.ESTADO_SUBSANAR,
        ):
            raise ValidationError({"estado": "El estado seleccionado es inválido."})

        rendicion = RendicionCuentaMensual.objects.select_for_update().get(
            pk=documento.rendicion_cuenta_mensual_id
        )
        if (
            rendicion.subestado_proceso != RendicionCuentaMensual.SUBESTADO_EN_CURSO
            or rendicion.etapa_proceso
            not in (
                RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION,
                RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA,
            )
        ):
            raise ValidationError(
                {
                    "detail": (
                        "La rendición no admite revisión de documentos en su estado actual."
                    )
                }
            )

        if (
            not RendicionCuentaMensualService._documentos_vigentes_queryset(rendicion)
            .filter(pk=documento.pk)
            .exists()
        ):
            raise ValidationError("Solo se pueden revisar documentos vigentes.")

        observaciones_limpias = (observaciones or "").strip()
        if estado == DocumentacionAdjunta.ESTADO_SUBSANAR and not observaciones_limpias:
            raise ValidationError(
                {
                    "observaciones": (
                        "Debe ingresar observaciones para enviar el documento a subsanar."
                    )
                }
            )

        documento.revision_estado = estado
        documento.revision_etapa = rendicion.etapa_proceso
        documento.revision_observaciones = (
            observaciones_limpias or None
            if estado == DocumentacionAdjunta.ESTADO_SUBSANAR
            else None
        )
        documento.save(
            update_fields=[
                "revision_estado",
                "revision_etapa",
                "revision_observaciones",
                "ultima_modificacion",
            ]
        )
        RendicionCuentaMensualService._aplicar_usuario_ultima_modificacion(
            rendicion, actor
        )
        if getattr(actor, "is_authenticated", False):
            rendicion.save(
                update_fields=["usuario_ultima_modificacion", "ultima_modificacion"]
            )
        return documento

    @staticmethod
    @transaction.atomic
    def eliminar_rendicion_mobile(rendicion):
        RendicionCuentaMensualService._validar_rendicion_editable(rendicion)
        rendicion.delete()

    @staticmethod
    def crear_rendicion_cuenta_mensual(comedor, data):
        try:
            archivos_adjuntos = (
                RendicionCuentaMensualService._get_archivos_adjuntos_data(data)
            )
            rendicion = RendicionCuentaMensual.objects.create(
                comedor=comedor,
                mes=data.get("mes"),
                anio=data.get("anio"),
                convenio=data.get("convenio"),
                numero_rendicion=data.get("numero_rendicion"),
                periodo_inicio=data.get("periodo_inicio"),
                periodo_fin=data.get("periodo_fin"),
                estado=data.get("estado") or RendicionCuentaMensual.ESTADO_ELABORACION,
                documento_adjunto=data.get("documento_adjunto"),
                observaciones=data.get("observaciones"),
            )
            RendicionCuentaMensualService._asignar_archivos_adjuntos(
                rendicion, archivos_adjuntos
            )
            return rendicion
        except Exception:
            logger.exception(
                "Error en RendicionCuentaMensualService.crear_rendicion_cuenta_mensual",
                extra={"comedor_pk": getattr(comedor, "pk", None)},
            )
            raise

    @staticmethod
    def actualizar_rendicion_cuenta_mensual(rendicion, data):
        try:
            archivos_adjuntos = (
                RendicionCuentaMensualService._get_archivos_adjuntos_data(data)
            )
            rendicion.mes = data.get("mes")
            rendicion.anio = data.get("anio")
            rendicion.convenio = data.get("convenio")
            rendicion.numero_rendicion = data.get("numero_rendicion")
            rendicion.periodo_inicio = data.get("periodo_inicio")
            rendicion.periodo_fin = data.get("periodo_fin")
            rendicion.estado = (
                data.get("estado") or RendicionCuentaMensual.ESTADO_ELABORACION
            )
            rendicion.documento_adjunto = data.get("documento_adjunto")
            rendicion.observaciones = data.get("observaciones")
            RendicionCuentaMensualService._asignar_archivos_adjuntos(
                rendicion, archivos_adjuntos
            )
            rendicion.save()
            return rendicion
        except Exception:
            logger.exception(
                "Error en RendicionCuentaMensualService.actualizar_rendicion_cuenta_mensual",
                extra={"rendicion_pk": getattr(rendicion, "pk", None)},
            )
            raise

    @staticmethod
    def eliminar_rendicion_cuenta_mensual(rendicion):
        try:
            rendicion.delete()
        except Exception:
            logger.exception(
                "Error en RendicionCuentaMensualService.eliminar_rendicion_cuenta_mensual",
                extra={"rendicion_pk": getattr(rendicion, "pk", None)},
            )
            raise

    @staticmethod
    def obtener_rendiciones_cuentas_mensuales(comedor):
        try:
            return RendicionCuentaMensualService._get_project_queryset(comedor)
        except Exception:
            logger.exception(
                "Error en RendicionCuentaMensualService.obtener_rendiciones_cuentas_mensuales",
                extra={"comedor_pk": getattr(comedor, "pk", None)},
            )
            raise

    @staticmethod
    def obtener_todas_rendiciones_cuentas_mensuales():
        try:
            return (
                RendicionCuentaMensual.objects.filter(deleted_at__isnull=True)
                .select_related(
                    "comedor",
                    "comedor__organizacion",
                    "comedor__proyecto",
                    "proyecto__organizacion",
                )
                .prefetch_related(
                    "proyecto__territoriales",
                    "comedor__proyecto__territoriales",
                    "comedor__organizacion__proyectos__territoriales",
                    "proyecto__organizacion__territoriales_abordaje_comunitario",
                    "comedor__organizacion__territoriales_abordaje_comunitario",
                )
                .annotate(
                    # Región/subzona del proyecto de la rendición (o del
                    # comedor); si el proyecto no la tiene, la anterior de su
                    # organización.
                    region_abordaje_id=Case(
                        When(
                            proyecto__isnull=False,
                            then=Coalesce(
                                F("proyecto__region_abordaje_id"),
                                F("proyecto__organizacion__region_abordaje_id"),
                            ),
                        ),
                        default=Coalesce(
                            F("comedor__proyecto__region_abordaje_id"),
                            F("comedor__organizacion__region_abordaje_id"),
                        ),
                    ),
                    subzona_abordaje_id=Case(
                        When(
                            proyecto__isnull=False,
                            then=Coalesce(
                                F("proyecto__subzona_abordaje_id"),
                                F("proyecto__organizacion__subzona_abordaje_id"),
                            ),
                        ),
                        default=Coalesce(
                            F("comedor__proyecto__subzona_abordaje_id"),
                            F("comedor__organizacion__subzona_abordaje_id"),
                        ),
                    ),
                )
                .order_by("-ultima_modificacion", "-id")
            )
        except Exception:
            logger.exception(
                "Error en RendicionCuentaMensualService.obtener_todas_rendiciones_cuentas_mensuales"
            )
            raise

    @staticmethod
    def q_territorial_asignado(user_id):
        """Rendiciones cuya organización tiene asignado al territorial.

        La organización es la del proyecto; sin proyecto, la del comedor
        (rendiciones históricas). Se resuelve por ids de organización, con una
        subconsulta sobre la tabla M2M: usa los índices de las FK, no duplica
        filas y la negación del operador ``ne`` sigue siendo correcta.
        """
        organizacion_ids = (
            Organizacion.territoriales_abordaje_comunitario.through.objects.filter(
                user_id=user_id
            ).values("organizacion_id")
        )
        proyectos_ids = ProyectoOrganizacion.objects.filter(
            territoriales__pk=user_id
        ).values("pk")
        historicas = (
            RendicionCuentaMensual.objects.filter(proyecto__isnull=True)
            .filter(
                Exists(
                    ProyectoOrganizacion.objects.filter(
                        organizacion_id=OuterRef("comedor__organizacion_id"),
                        codigo=OuterRef("comedor__codigo_de_proyecto"),
                        territoriales__pk=user_id,
                    )
                )
            )
            .values("pk")
        )
        return (
            Q(proyecto_id__in=proyectos_ids)
            | Q(pk__in=historicas)
            | Q(proyecto__organizacion_id__in=organizacion_ids)
            | Q(proyecto__isnull=True, comedor__organizacion_id__in=organizacion_ids)
            | Q(proyecto__isnull=True, comedor__proyecto_id__in=proyectos_ids)
        )

    @staticmethod
    def territoriales_asignados_display(rendicion):
        if rendicion.proyecto_id:
            organizacion = rendicion.proyecto.organizacion
            por_proyecto = list(rendicion.proyecto.territoriales.all())
        elif rendicion.comedor_id:
            organizacion = rendicion.comedor.organizacion
            proyecto = getattr(rendicion.comedor, "proyecto", None)
            if proyecto is None:
                proyecto = (
                    next(
                        (
                            item
                            for item in organizacion.proyectos.all()
                            if item.codigo == rendicion.comedor.codigo_de_proyecto
                        ),
                        None,
                    )
                    if organizacion
                    else None
                )
            por_proyecto = list(proyecto.territoriales.all()) if proyecto else []
        else:
            organizacion = None
            por_proyecto = []
        if organizacion is None:
            return ""
        # ``.all()`` aprovecha el prefetch del listado; se ordena en memoria.
        territoriales = sorted(
            {
                user.pk: user
                for user in [
                    *organizacion.territoriales_abordaje_comunitario.all(),
                    *por_proyecto,
                ]
            }.values(),
            key=lambda user: (user.last_name, user.first_name, user.username),
        )
        return ", ".join(etiqueta_territorial(user) for user in territoriales)

    @staticmethod
    def obtener_rendicion_cuenta_mensual(id_enviado):
        try:
            return get_object_or_404(RendicionCuentaMensual, pk=id_enviado)
        except Exception:
            logger.exception(
                "Error en RendicionCuentaMensualService.obtener_rendicion_cuenta_mensual para %s",
                id_enviado,
            )
            raise

    @staticmethod
    def cantidad_rendiciones_cuentas_mensuales(comedor):
        try:
            return RendicionCuentaMensualService._get_project_queryset(comedor).count()
        except Exception:
            logger.exception(
                "Error en RendicionCuentaMensualService.cantidad_rendiciones_cuentas_mensuales",
                extra={"comedor_pk": getattr(comedor, "pk", None)},
            )
            raise


class RendicionesOrganizacionService:
    """Consultas de rendiciones mostradas dentro del legajo de Organización."""

    @staticmethod
    def obtener_rendiciones(
        organizacion, codigo_proyecto=None, linea_programatica=None
    ):
        """Rendiciones de la organización, con o sin proyecto.

        ``linea_programatica`` filtra por la línea guardada en cada rendición
        (#2745, definición 23); sin ese parámetro el resultado no cambia.
        """
        queryset = (
            RendicionCuentaMensual.objects.filter(
                deleted_at__isnull=True,
            )
            .filter(
                Q(proyecto__organizacion=organizacion)
                | Q(
                    comedor__organizacion=organizacion,
                    comedor__deleted_at__isnull=True,
                )
            )
            .select_related(
                "proyecto",
                "proyecto__organizacion",
                "comedor",
                "comedor__organizacion",
            )
            .distinct()
            .order_by("-periodo_inicio", "-id")
        )
        codigo = (codigo_proyecto or "").strip()
        if codigo:
            queryset = queryset.filter(
                Q(comedor__proyecto__codigo=codigo)
                | Q(comedor__codigo_de_proyecto=codigo)
                | Q(proyecto__codigo=codigo)
            )
        if linea_programatica:
            queryset = queryset.filter(linea_programatica=linea_programatica)
        return queryset

    @staticmethod
    def obtener_proyectos(organizacion):
        """Códigos activos relacionados directamente con la organización."""
        proyectos = set(
            ProyectoOrganizacion.objects.filter(
                organizacion=organizacion,
                activo=True,
            ).values_list("codigo", flat=True)
        )
        proyectos.update(
            Comedor.objects.filter(
                organizacion=organizacion,
                deleted_at__isnull=True,
            )
            .exclude(codigo_de_proyecto__isnull=True)
            .exclude(codigo_de_proyecto="")
            .values_list("codigo_de_proyecto", flat=True)
        )
        return sorted(proyectos)


class RendicionProcesoService:
    ACCION_INICIAR_TERRITORIAL = "iniciar_revision_territorial"
    ACCION_FINALIZAR_TERRITORIAL = "finalizar_revision_territorial"
    ACCION_INICIAR_REVISION_AUDITORIA = "iniciar_revision_auditoria"
    ACCION_FINALIZAR_REVISION_AUDITORIA = "finalizar_revision_auditoria"
    ACCION_INICIAR_AUDITORIA = "iniciar_auditoria"
    ACCION_FINALIZAR_SIN_OBSERVACIONES = "finalizar_sin_observaciones"
    ACCION_FINALIZAR_CON_OBSERVACIONES = "finalizar_con_observaciones"
    ACCION_INICIAR_REGULARIZACION = "iniciar_regularizacion"
    ACCION_FINALIZAR_REGULARIZACION = "finalizar_regularizacion"

    ETAPAS_REVISION = (
        RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION,
        RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA,
    )
    SUBESTADOS_CAMBIO_MANUAL = (
        RendicionCuentaMensual.SUBESTADO_PENDIENTE,
        RendicionCuentaMensual.SUBESTADO_EN_CURSO,
        RendicionCuentaMensual.SUBESTADO_SUBSANADO,
    )

    @staticmethod
    def _documentos_observados_al_finalizar(rendicion):
        documentos = list(
            RendicionCuentaMensualService._documentos_vigentes_queryset(  # pylint: disable=protected-access
                rendicion
            )
        )
        for documento in documentos:
            if (
                documento.revision_etapa == rendicion.etapa_proceso
                and documento.revision_estado
            ):
                documento.estado = documento.revision_estado
                documento.observaciones = documento.revision_observaciones
        if any(
            documento.estado == DocumentacionAdjunta.ESTADO_PRESENTADO
            for documento in documentos
        ):
            raise ValidationError(
                "No se puede finalizar la etapa mientras existan documentos sin revisar."
            )
        for documento in documentos:
            documento.revision_estado = None
            documento.revision_etapa = None
            documento.revision_observaciones = None
            documento.save(
                update_fields=[
                    "estado",
                    "observaciones",
                    "revision_estado",
                    "revision_etapa",
                    "revision_observaciones",
                    "ultima_modificacion",
                ]
            )
        return [
            documento
            for documento in documentos
            if documento.estado == DocumentacionAdjunta.ESTADO_SUBSANAR
        ]

    @staticmethod
    def _enviar_documentos_a_subsanacion(rendicion, documentos, actor):
        rendicion.estado = RendicionCuentaMensual.ESTADO_SUBSANAR
        rendicion.subestado_proceso = (
            RendicionCuentaMensual.SUBESTADO_PENDIENTE_CORRECCIONES
        )
        for documento in documentos:
            RendicionCuentaMensualService._crear_notificacion_mobile_revision_documento(  # pylint: disable=protected-access
                documento=documento,
                actor=actor,
            )

    @staticmethod
    def _validar_estado(rendicion, etapa, subestados):
        if (
            rendicion.etapa_proceso != etapa
            or rendicion.subestado_proceso not in subestados
        ):
            raise ValidationError(
                "La acción no corresponde al estado actual de la rendición."
            )

    @staticmethod
    def _bloquear_scope_territorial(rendicion):
        """Bloquea el ancla del proyecto y la rendición, y la relee."""
        proyecto = rendicion.proyecto
        comedor = rendicion.comedor
        organizacion_id = (
            proyecto.organizacion_id
            if proyecto
            else getattr(comedor, "organizacion_id", None)
        )
        # La organización es el ancla común entre la FK de proyecto y el
        # código histórico. Bloquear solo la rendición permitiría dos inicios.
        if organizacion_id:
            Organizacion.objects.select_for_update().get(pk=organizacion_id)
        elif comedor:
            Comedor.objects.select_for_update().get(pk=comedor.pk)
        RendicionCuentaMensual.objects.select_for_update().get(pk=rendicion.pk)
        rendicion.refresh_from_db()

    @staticmethod
    def _bloquear_revision_territorial(rendicion):
        """Serializa el inicio y valida estado y cupo del proyecto, con históricas."""
        RendicionProcesoService._bloquear_scope_territorial(rendicion)
        RendicionProcesoService._validar_estado(
            rendicion,
            RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION,
            {
                RendicionCuentaMensual.SUBESTADO_PENDIENTE,
                RendicionCuentaMensual.SUBESTADO_SUBSANADO,
            },
        )
        conflicto = RendicionProcesoService._conflicto_cupo_territorial(
            rendicion,
            cede_ante_antiguas=rendicion.subestado_proceso
            == RendicionCuentaMensual.SUBESTADO_SUBSANADO,
        )
        if conflicto:
            raise ValidationError(
                f"No se puede iniciar la revisión territorial: la rendición "
                f"#{conflicto.pk} del mismo proyecto está en revisión territorial "
                "en curso, pendiente de correcciones o subsanada. "
                "Debe pasar a Revisión para Carga pendiente para iniciar otra."
            )

    @staticmethod
    def _conflicto_cupo_territorial(rendicion, *, cede_ante_antiguas=False):
        """Otra rendición del proyecto que ocupa el cupo territorial, o ``None``."""
        proyecto = rendicion.proyecto
        comedor = rendicion.comedor
        organizacion_id = (
            proyecto.organizacion_id
            if proyecto
            else getattr(comedor, "organizacion_id", None)
        )
        codigo = (
            proyecto.codigo
            if proyecto
            else getattr(comedor, "codigo_de_proyecto", "") or ""
        ).strip()
        scope = Q(proyecto=proyecto) if proyecto else Q(pk=rendicion.pk)
        if codigo and organizacion_id:
            scope = Q(
                proyecto__organizacion_id=organizacion_id,
                proyecto__codigo=codigo,
            ) | Q(
                proyecto__isnull=True,
                comedor__organizacion_id=organizacion_id,
                comedor__codigo_de_proyecto=codigo,
            )
        elif not proyecto and comedor:
            scope = Q(proyecto__isnull=True, comedor=comedor)
        ocupa_cupo = Q(
            subestado_proceso__in=[
                RendicionCuentaMensual.SUBESTADO_PENDIENTE_CORRECCIONES,
                RendicionCuentaMensual.SUBESTADO_SUBSANADO,
            ]
        )
        if cede_ante_antiguas:
            # Una subsanada ya ocupa el cupo. Si convive con otras (datos previos
            # a la regla), cede solo ante las más antiguas: así siempre hay una
            # que puede reanudarse y el proyecto no queda bloqueado sin salida.
            ocupa_cupo &= Q(pk__lt=rendicion.pk)
        return (
            RendicionCuentaMensual.objects.filter(
                scope,
                Q(subestado_proceso=RendicionCuentaMensual.SUBESTADO_EN_CURSO)
                | ocupa_cupo,
                deleted_at__isnull=True,
                etapa_proceso=RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION,
            )
            .exclude(pk=rendicion.pk)
            .order_by("pk")
            .first()
        )

    @staticmethod
    def estados_revision_disponibles(rendicion):
        """Destinos del cambio manual: pares ``("etapa:subestado", etiqueta)``.

        Solo aplica a Revisión Territorial y Revisión para Carga, y nunca ofrece
        «Pendiente de correcciones»: ese estado nace de una interacción con la
        PWA (issue #2728).
        """
        if rendicion.etapa_proceso not in RendicionProcesoService.ETAPAS_REVISION:
            return []
        etapas = dict(RendicionCuentaMensual.ETAPA_PROCESO_CHOICES)
        subestados = dict(RendicionCuentaMensual.SUBESTADO_PROCESO_CHOICES)
        actual = (rendicion.etapa_proceso, rendicion.subestado_proceso)
        return [
            (f"{etapa}:{subestado}", f"{etapas[etapa]} {subestados[subestado].lower()}")
            for etapa in RendicionProcesoService.ETAPAS_REVISION
            for subestado in RendicionProcesoService.SUBESTADOS_CAMBIO_MANUAL
            if (etapa, subestado) != actual
        ]

    @staticmethod
    @transaction.atomic
    def cambiar_estado_revision(*, rendicion, etapa, subestado, actor=None):
        """Cambio manual de estado del usuario revisor (issue #2728).

        Mueve la rendición entre los estados de las dos etapas de revisión sin
        tocar documentos ni solicitudes: la gestión posterior es la propia del
        estado destino, con los permisos de esa etapa.
        """
        RendicionProcesoService._bloquear_scope_territorial(rendicion)
        if rendicion.etapa_proceso not in RendicionProcesoService.ETAPAS_REVISION:
            raise ValidationError(
                "Solo se puede modificar el estado de rendiciones en Revisión "
                "Territorial o Revisión para Carga."
            )
        if (
            etapa not in RendicionProcesoService.ETAPAS_REVISION
            or subestado not in RendicionProcesoService.SUBESTADOS_CAMBIO_MANUAL
        ):
            raise ValidationError("El estado seleccionado no es válido.")
        if (etapa, subestado) == (rendicion.etapa_proceso, rendicion.subestado_proceso):
            raise ValidationError("La rendición ya se encuentra en ese estado.")

        territorial = RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION
        ocupan_cupo = {
            RendicionCuentaMensual.SUBESTADO_EN_CURSO,
            RendicionCuentaMensual.SUBESTADO_PENDIENTE_CORRECCIONES,
            RendicionCuentaMensual.SUBESTADO_SUBSANADO,
        }
        ya_ocupa_cupo = (
            rendicion.etapa_proceso == territorial
            and rendicion.subestado_proceso in ocupan_cupo
        )
        if etapa == territorial and subestado in ocupan_cupo and not ya_ocupa_cupo:
            conflicto = RendicionProcesoService._conflicto_cupo_territorial(rendicion)
            if conflicto:
                raise ValidationError(
                    f"No se puede enviar a ese estado: la rendición "
                    f"#{conflicto.pk} del mismo proyecto está en revisión "
                    "territorial en curso, pendiente de correcciones o subsanada."
                )

        estado_previo = rendicion.estado_proceso_display
        etapa_previa = rendicion.etapa_proceso
        rendicion.etapa_proceso = etapa
        rendicion.subestado_proceso = subestado
        rendicion.estado = RendicionCuentaMensual.ESTADO_REVISION
        if etapa == territorial:
            rendicion.fecha_validacion_territorial = None
        elif rendicion.fecha_validacion_territorial is None:
            rendicion.fecha_validacion_territorial = timezone.now()
        RendicionCuentaMensualService._aplicar_usuario_ultima_modificacion(  # pylint: disable=protected-access
            rendicion, actor
        )
        if etapa != etapa_previa:
            RendicionCuentaMensualService.resetear_visualizaciones_rendicion(rendicion)
        rendicion.save()
        # Ningún destino espera correcciones: el aviso mobile deja de aplicar.
        RendicionCuentaMensualService._archivar_notificaciones_mobile_rendicion(  # pylint: disable=protected-access
            rendicion
        )
        logger.info(
            "Cambio manual de estado de rendición: %s -> %s",
            estado_previo,
            rendicion.estado_proceso_display,
            extra={
                "rendicion_id": rendicion.pk,
                "usuario_id": getattr(actor, "pk", None),
            },
        )
        return rendicion

    @staticmethod
    @transaction.atomic
    def ejecutar(
        *, rendicion, accion, datos, actor=None
    ):  # pylint: disable=too-many-statements,too-many-branches,too-many-locals
        acciones_auditoria = {
            RendicionProcesoService.ACCION_INICIAR_AUDITORIA,
            RendicionProcesoService.ACCION_FINALIZAR_SIN_OBSERVACIONES,
            RendicionProcesoService.ACCION_FINALIZAR_CON_OBSERVACIONES,
        }
        acciones_regularizacion = {
            RendicionProcesoService.ACCION_INICIAR_REGULARIZACION,
            RendicionProcesoService.ACCION_FINALIZAR_REGULARIZACION,
        }
        if accion in {
            RendicionProcesoService.ACCION_FINALIZAR_TERRITORIAL,
            RendicionProcesoService.ACCION_INICIAR_REVISION_AUDITORIA,
            RendicionProcesoService.ACCION_FINALIZAR_REVISION_AUDITORIA,
        }:
            rendicion = RendicionCuentaMensual.objects.select_for_update().get(
                pk=rendicion.pk
            )
        if accion in acciones_auditoria:
            rendicion = RendicionCuentaMensual.objects.select_for_update().get(
                pk=rendicion.pk
            )
            if (
                rendicion.fecha_gestion_auditoria
                or rendicion.genera_acta_auditoria is True
            ):
                raise ValidationError(
                    "La gestión de auditoría está cerrada y no admite nuevas acciones."
                )
        grupo_regularizacion = []
        if accion in acciones_regularizacion:
            # Solo se propaga a rendiciones con este origen: los vínculos
            # legados sin origen no replicaban estado y no deben empezar a hacerlo.
            grupo_regularizacion = list(
                RendicionCuentaMensual.objects.select_for_update()
                .filter(Q(pk=rendicion.pk) | Q(rendicion_origen_acta_id=rendicion.pk))
                .order_by("pk")
            )
            rendicion = next(
                item for item in grupo_regularizacion if item.pk == rendicion.pk
            )
            if not rendicion.es_origen_acta:
                raise ValidationError(
                    "La regularización debe gestionarse desde la rendición "
                    "que originó el acta de auditoría."
                )
        etapa_previa = rendicion.etapa_proceso
        rendiciones_para_asociar = None
        ahora = timezone.now()
        pendiente = RendicionCuentaMensual.SUBESTADO_PENDIENTE
        en_curso = RendicionCuentaMensual.SUBESTADO_EN_CURSO
        subsanado = RendicionCuentaMensual.SUBESTADO_SUBSANADO
        finalizada = RendicionCuentaMensual.SUBESTADO_FINALIZADA

        if accion == RendicionProcesoService.ACCION_INICIAR_TERRITORIAL:
            # Valida el estado bajo bloqueo antes de evaluar el cupo del proyecto.
            RendicionProcesoService._bloquear_revision_territorial(rendicion)
            rendicion.subestado_proceso = en_curso
            rendicion.estado = RendicionCuentaMensual.ESTADO_REVISION
        elif accion == RendicionProcesoService.ACCION_FINALIZAR_TERRITORIAL:
            RendicionProcesoService._validar_estado(
                rendicion,
                RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION,
                {en_curso},
            )
            documentos_observados = (
                RendicionProcesoService._documentos_observados_al_finalizar(rendicion)
            )
            tiene_documentos_faltantes = (
                rendicion.solicitudes_documentos_faltantes.filter(activa=True).exists()
            )
            if documentos_observados or tiene_documentos_faltantes:
                RendicionProcesoService._enviar_documentos_a_subsanacion(
                    rendicion, documentos_observados, actor
                )
            else:
                rendicion.fecha_validacion_territorial = ahora
                rendicion.etapa_proceso = (
                    RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA
                )
                rendicion.subestado_proceso = pendiente
                rendicion.estado = RendicionCuentaMensual.ESTADO_REVISION
        elif accion == RendicionProcesoService.ACCION_INICIAR_REVISION_AUDITORIA:
            RendicionProcesoService._validar_estado(
                rendicion,
                RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA,
                {pendiente, subsanado},
            )
            es_primer_inicio_auditoria = rendicion.subestado_proceso == pendiente
            rendicion.subestado_proceso = en_curso
            rendicion.estado = RendicionCuentaMensual.ESTADO_REVISION
            if es_primer_inicio_auditoria:
                documentos_validados_ids = list(
                    RendicionCuentaMensualService._documentos_vigentes_queryset(  # pylint: disable=protected-access
                        rendicion
                    )
                    .filter(estado=DocumentacionAdjunta.ESTADO_VALIDADO)
                    .values_list("pk", flat=True)
                )
                DocumentacionAdjunta.objects.filter(
                    pk__in=documentos_validados_ids
                ).update(
                    estado=DocumentacionAdjunta.ESTADO_PRESENTADO,
                    observaciones=None,
                )
        elif accion == RendicionProcesoService.ACCION_FINALIZAR_REVISION_AUDITORIA:
            RendicionProcesoService._validar_estado(
                rendicion,
                RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA,
                {en_curso},
            )
            documentos_observados = (
                RendicionProcesoService._documentos_observados_al_finalizar(rendicion)
            )
            tiene_documentos_faltantes = (
                rendicion.solicitudes_documentos_faltantes.filter(activa=True).exists()
            )
            if documentos_observados or tiene_documentos_faltantes:
                RendicionProcesoService._enviar_documentos_a_subsanacion(
                    rendicion, documentos_observados, actor
                )
            else:
                rendicion.fecha_validacion_auditoria = ahora
                rendicion.etapa_proceso = RendicionCuentaMensual.ETAPA_AUDITORIA
                rendicion.subestado_proceso = pendiente
                rendicion.estado = RendicionCuentaMensual.ESTADO_FINALIZADA
        elif accion == RendicionProcesoService.ACCION_INICIAR_AUDITORIA:
            RendicionProcesoService._validar_estado(
                rendicion,
                RendicionCuentaMensual.ETAPA_AUDITORIA,
                {pendiente},
            )
            rendicion.fecha_carga_auditoria = ahora
            rendicion.subestado_proceso = en_curso
        elif accion in {
            RendicionProcesoService.ACCION_FINALIZAR_SIN_OBSERVACIONES,
            RendicionProcesoService.ACCION_FINALIZAR_CON_OBSERVACIONES,
        }:
            RendicionProcesoService._validar_estado(
                rendicion,
                RendicionCuentaMensual.ETAPA_AUDITORIA,
                {en_curso},
            )
            rendiciones_seleccionadas = list(datos.get("rendiciones_incluidas") or [])
            es_linea_tradicional = (
                rendicion.linea_programatica == RendicionCuentaMensual.LINEA_TRADICIONAL
            )
            if not es_linea_tradicional and rendiciones_seleccionadas:
                raise ValidationError(
                    {
                        "rendiciones_incluidas": (
                            "Abordaje Comunitario - Línea Secos no admite "
                            "rendiciones incluidas en el acta."
                        )
                    }
                )

            genera_acta = datos.get("genera_acta_auditoria")
            if es_linea_tradicional:
                if not isinstance(genera_acta, bool):
                    raise ValidationError(
                        {
                            "genera_acta_auditoria": (
                                "Indicá si se genera acta de auditoría."
                            )
                        }
                    )
                if not genera_acta and rendiciones_seleccionadas:
                    raise ValidationError(
                        {
                            "rendiciones_incluidas": (
                                "No se pueden seleccionar rendiciones si no se "
                                "genera acta de auditoría."
                            )
                        }
                    )
                if genera_acta:
                    seleccionadas_ids = {
                        seleccionada.pk for seleccionada in rendiciones_seleccionadas
                    }
                    elegibles_ids = set(
                        RendicionCuentaMensualService.rendiciones_elegibles_para_acta(
                            rendicion
                        )
                        .filter(pk__in=seleccionadas_ids)
                        .values_list("pk", flat=True)
                    )
                    if seleccionadas_ids != elegibles_ids:
                        raise ValidationError(
                            {
                                "rendiciones_incluidas": (
                                    "La selección contiene rendiciones que no son "
                                    "elegibles para el acta."
                                )
                            }
                        )
                    rendiciones_para_asociar = rendiciones_seleccionadas

            rendicion.monto_rendido = datos["monto_rendido"]
            rendicion.monto_observado = datos.get("monto_observado")
            if es_linea_tradicional:
                rendicion.genera_acta_auditoria = genera_acta
            if rendicion.genera_acta_auditoria is True:
                rendicion.rendicion_origen_acta = rendicion
            acta_auditoria = datos.get("acta_auditoria")
            if acta_auditoria:
                rendicion.acta_auditoria = acta_auditoria
            rendicion.observaciones = datos.get("observaciones") or None
            rendicion.fecha_auditada = ahora
            rendicion.subestado_proceso = (
                RendicionCuentaMensual.SUBESTADO_FINALIZADA_CON_OBSERVACIONES
                if accion == RendicionProcesoService.ACCION_FINALIZAR_CON_OBSERVACIONES
                else finalizada
            )
        elif accion == RendicionProcesoService.ACCION_INICIAR_REGULARIZACION:
            RendicionProcesoService._validar_estado(
                rendicion,
                RendicionCuentaMensual.ETAPA_AUDITORIA,
                {RendicionCuentaMensual.SUBESTADO_FINALIZADA_CON_OBSERVACIONES},
            )
            rendicion.etapa_proceso = RendicionCuentaMensual.ETAPA_REGULARIZACION
            rendicion.subestado_proceso = en_curso
        elif accion == RendicionProcesoService.ACCION_FINALIZAR_REGULARIZACION:
            RendicionProcesoService._validar_estado(
                rendicion,
                RendicionCuentaMensual.ETAPA_REGULARIZACION,
                {en_curso},
            )
            rendicion.documento_regularizacion = datos["documento_regularizacion"]
            rendicion.fecha_regularizacion = ahora
            rendicion.subestado_proceso = finalizada
        else:
            raise ValidationError("Acción de proceso inválida.")

        RendicionCuentaMensualService._aplicar_usuario_ultima_modificacion(  # pylint: disable=protected-access
            rendicion, actor
        )
        if rendicion.etapa_proceso != etapa_previa:
            RendicionCuentaMensualService.resetear_visualizaciones_rendicion(rendicion)
        rendicion.save()
        # `_validar_estado` solo permite finalizar desde `en_curso`: la asociación
        # se define una única vez y no revalida ni borra vínculos históricos.
        if rendiciones_para_asociar is not None:
            rendicion.rendiciones_incluidas.set(rendiciones_para_asociar)
        for incluida in grupo_regularizacion:
            if incluida.pk == rendicion.pk:
                continue
            if incluida.etapa_proceso != rendicion.etapa_proceso:
                RendicionCuentaMensualService.resetear_visualizaciones_rendicion(
                    incluida
                )
            for campo in (
                "etapa_proceso",
                "subestado_proceso",
                "documento_regularizacion",
                "fecha_regularizacion",
            ):
                setattr(incluida, campo, getattr(rendicion, campo))
            # pylint: disable=protected-access
            RendicionCuentaMensualService._aplicar_usuario_ultima_modificacion(
                incluida, actor
            )
            incluida.save()
        return rendicion
