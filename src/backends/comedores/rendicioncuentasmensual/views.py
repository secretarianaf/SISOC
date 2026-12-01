# pylint: disable=too-many-lines
import json
import os
import re

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.contrib.auth.mixins import LoginRequiredMixin
from django.shortcuts import get_object_or_404, render
from django.views.decorators.http import require_POST
from django.http import FileResponse, Http404, JsonResponse
from django.urls import reverse, reverse_lazy
from django.utils.functional import cached_property
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Case, CharField, F, Q, When
from django.http import HttpResponseRedirect
from django.views.generic import (
    ListView,
    DetailView,
    CreateView,
    UpdateView,
    DeleteView,
)
from django.views import View
from comedores.services.comedor_service import ComedorService
from core.services.advanced_filters import AdvancedFilterEngine
from core.services.favorite_filters import SeccionesFiltrosFavoritos
from core.mixins import CSVExportMixin
from core.services.column_preferences import build_columns_context_from_fields
from core.soft_delete.preview import build_delete_preview
from core.soft_delete.view_helpers import (
    SoftDeleteDeleteViewMixin,
    is_soft_deletable_instance,
)
from iam.services import user_has_permission_code
from rendicioncuentasmensual.models import RendicionCuentaMensual, DocumentacionAdjunta
from rendicioncuentasmensual.services import RendicionCuentaMensualService
from rendicioncuentasmensual.services import RendicionProcesoService
from rendicioncuentasmensual import services_pdf_descarga
from rendicioncuentasmensual.forms import (
    RendicionCuentaMensualForm,
    DocumentacionAdjuntaForm,
    RendicionProcesoForm,
    RendicionDatosForm,
)
from rendicioncuentasmensual.auditoria import (
    AuditoriaBusquedaForm,
    AuditoriaForm,
    AuditoriaService,
)
from rendicioncuentasmensual.filter_config import (
    BOOL_OPS,
    CHOICE_OPS,
    DATE_OPS,
    FIELD_MAP,
    FIELD_TYPES,
    NUM_OPS,
    TERRITORIAL_ASIGNADO_FIELD,
    TEXT_OPS,
    get_filters_ui_config,
)


def _validar_alcance_rendicion(rendicion, user):
    """404 si el comedor de la rendición queda fuera del alcance del usuario."""
    if rendicion is not None and rendicion.comedor_id is not None:
        ComedorService.get_scoped_comedor_or_404(rendicion.comedor_id, user)


class RendicionEnAlcanceMixin:
    """Valida el alcance del usuario sobre el comedor de la rendición pedida."""

    def get_object(self, queryset=None):
        rendicion = super().get_object(queryset)
        _validar_alcance_rendicion(rendicion, self.request.user)
        return rendicion


def _get_rendicion_en_alcance(pk, user):
    rendicion = RendicionCuentaMensualService.obtener_rendicion_cuenta_mensual(pk)
    _validar_alcance_rendicion(rendicion, user)
    return rendicion


@login_required
@require_POST
def eliminar_archivo(request, archivo_id):
    archivo = get_object_or_404(DocumentacionAdjunta, id=archivo_id)
    _validar_alcance_rendicion(archivo.rendicion_cuenta_mensual, request.user)
    preview_enabled = str(
        request.GET.get("preview") or request.POST.get("preview") or ""
    )
    if preview_enabled in {"1", "true", "True"} and is_soft_deletable_instance(archivo):
        return JsonResponse(
            {
                "success": True,
                "preview": build_delete_preview(archivo),
            }
        )

    if is_soft_deletable_instance(archivo):
        archivo.delete(user=request.user, cascade=True)
    else:
        archivo.delete()
    return JsonResponse(
        {"success": True, "message": "Archivo eliminado correctamente."}
    )


class RendicionCuentaMensualListView(LoginRequiredMixin, ListView):
    model = RendicionCuentaMensual
    template_name = "rendicioncuentasmensual_list.html"
    context_object_name = "rendiciones_cuentas_mensuales"
    paginate_by = 10

    def get_queryset(self):
        """Retorna rendiciones ordenadas para evitar warning de paginación"""
        return RendicionCuentaMensual.objects.order_by("-id")

    @cached_property
    def comedor(self):
        # Shared by the native page and the React transport: same user scope.
        return ComedorService.get_scoped_comedor_or_404(
            self.kwargs["comedor_id"], self.request.user
        )

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        comedor_id = self.kwargs.get("comedor_id")
        context["rendiciones_cuentas_mensuales"] = (
            RendicionCuentaMensualService.obtener_rendiciones_cuentas_mensuales(
                self.comedor
            )
        )
        context["comedorid"] = comedor_id
        return context


class RendicionCuentaMensualGlobalListView(
    LoginRequiredMixin, CSVExportMixin, ListView
):
    model = RendicionCuentaMensual
    template_name = "rendicioncuentasmensual_global_list.html"
    context_object_name = "rendiciones_cuentas_mensuales"
    paginate_by = 25
    export_filename = "listado_rendiciones.csv"
    COLUMN_LIST_KEY = "rendiciones_global_list"
    COLUMN_DEFINITIONS = (
        ("proyecto", "Proyecto", "codigo_proyecto_efectivo"),
        ("organizacion", "Organización", "comedor.organizacion.nombre"),
        (
            TERRITORIAL_ASIGNADO_FIELD,
            "Territorial asignado",
            "territoriales_asignados_display",
        ),
        ("convenio", "Convenio", "convenio"),
        ("numero_rendicion", "Rendición", "numero_rendicion"),
        ("periodo", "Período", "periodo_exportacion"),
        ("etapa", "Etapa", "get_etapa_proceso_display"),
        ("estado", "Estado", "estado_proceso_display"),
        ("ultima_modificacion", "Última modificación", "ultima_modificacion"),
    )

    def _get_columns_context(self):
        return build_columns_context_from_fields(
            self.request,
            self.COLUMN_LIST_KEY,
            [{"title": title} for _key, title, _field in self.COLUMN_DEFINITIONS],
            [{"name": key} for key, _title, _field in self.COLUMN_DEFINITIONS],
            # Territorial asignado queda disponible en la configuración, pero no
            # cambia la grilla por defecto de quienes no la activen.
            default_keys=[
                key
                for key, _title, _field in self.COLUMN_DEFINITIONS
                if key != TERRITORIAL_ASIGNADO_FIELD
            ],
            required_keys=["proyecto"],
        )

    def get_export_columns(self):
        active_keys = self._get_columns_context()["column_active_keys"]
        definitions = {
            key: (title, field) for key, title, field in self.COLUMN_DEFINITIONS
        }
        return [definitions[key] for key in active_keys]

    def resolve_field(self, obj, field_path):
        if field_path == "periodo_exportacion":
            if obj.periodo_inicio and obj.periodo_fin:
                return f"{obj.periodo_inicio:%d/%m/%Y} - {obj.periodo_fin:%d/%m/%Y}"
            return f"{obj.mes}/{obj.anio}"
        if field_path == "territoriales_asignados_display":
            return RendicionCuentaMensualService.territoriales_asignados_display(obj)
        return super().resolve_field(obj, field_path)

    def get(self, request, *args, **kwargs):
        if request.GET.get("export") == "csv":
            return self.export_csv(self.get_queryset())
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        """Retorna todas las rendiciones activas para el listado global."""
        queryset = (
            RendicionCuentaMensualService.obtener_todas_rendiciones_cuentas_mensuales()
        )
        queryset = queryset.annotate(
            codigo_proyecto_efectivo=Case(
                When(proyecto__isnull=False, then=F("proyecto__codigo")),
                default=F("comedor__codigo_de_proyecto"),
                output_field=CharField(),
            )
        )
        engine = AdvancedFilterEngine(
            field_map=FIELD_MAP,
            field_types=FIELD_TYPES,
            allowed_ops={
                "text": TEXT_OPS,
                "number": NUM_OPS,
                "date": DATE_OPS,
                "choice": CHOICE_OPS,
                "boolean": BOOL_OPS,
            },
        )
        queryset = engine.filter_queryset(queryset, self.request.GET)
        queryset = self._filter_territorial_asignado(queryset)
        return self._filter_estado_proceso(queryset)

    def _filter_territorial_asignado(self, queryset):
        """Filtra por territorial de la organización; varios se combinan con OR."""
        try:
            payload = json.loads(self.request.GET.get("filters") or "{}")
        except (TypeError, json.JSONDecodeError):
            return queryset

        territorial_q = Q()
        tiene_territorial_valido = False
        for item in payload.get("items", []):
            if (
                not isinstance(item, dict)
                or item.get("field") != TERRITORIAL_ASIGNADO_FIELD
                or item.get("op") not in {"eq", "ne"}
            ):
                continue
            try:
                user_id = int(item.get("value"))
            except (TypeError, ValueError):
                continue
            item_q = RendicionCuentaMensualService.q_territorial_asignado(user_id)
            territorial_q |= ~item_q if item["op"] == "ne" else item_q
            tiene_territorial_valido = True

        return queryset.filter(territorial_q) if tiene_territorial_valido else queryset

    def _filter_estado_proceso(self, queryset):
        """Filtra por el valor compuesto que se muestra en la columna Estado."""
        try:
            payload = json.loads(self.request.GET.get("filters") or "{}")
        except (TypeError, json.JSONDecodeError):
            return queryset

        estado_q = Q()
        tiene_estado_valido = False
        for item in payload.get("items", []):
            if (
                not isinstance(item, dict)
                or item.get("field") != "estado_proceso"
                or item.get("op") not in {"eq", "ne"}
            ):
                continue
            estado = str(item.get("value"))
            try:
                etapa, subestado = estado.split(":", 1)
            except ValueError:
                continue
            etapas_validas = dict(RendicionCuentaMensual.ETAPA_PROCESO_CHOICES)
            subestados_validos = dict(RendicionCuentaMensual.SUBESTADO_PROCESO_CHOICES)
            if etapa not in etapas_validas or subestado not in subestados_validos:
                continue
            item_q = Q(etapa_proceso=etapa, subestado_proceso=subestado)
            estado_q |= ~item_q if item["op"] == "ne" else item_q
            tiene_estado_valido = True

        return queryset.filter(estado_q) if tiene_estado_valido else queryset

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        context["titulo_listado"] = "Rendiciones"
        context["reset_url"] = "rendicioncuentasmensual_global_list"
        context["filters_mode"] = True
        context["filters_action"] = reverse("rendicioncuentasmensual_global_list")
        request_export_url = (
            self.request.get_full_path()
            if hasattr(self.request, "get_full_path")
            else reverse("rendicioncuentasmensual_global_list")
        )
        separator = "&" if "?" in request_export_url else "?"
        context["export_url"] = f"{request_export_url}{separator}export=csv"
        context["filters_config"] = get_filters_ui_config()
        context["filters_js"] = "custom/js/advanced_filters.js"
        context["seccion_filtros_favoritos"] = SeccionesFiltrosFavoritos.RENDICIONES
        context.update(self._get_columns_context())
        context["active_columns"] = context["column_active_keys"]
        for rendicion in context["rendiciones_cuentas_mensuales"]:
            rendicion.territoriales_asignados_display = (
                RendicionCuentaMensualService.territoriales_asignados_display(rendicion)
            )
        context["breadcrumb_items"] = [
            {"text": "Organizaciones", "url": reverse_lazy("organizaciones")},
            {"text": "Rendiciones", "active": True},
        ]
        return context


class RendicionCuentaMensualDetailView(
    RendicionEnAlcanceMixin, LoginRequiredMixin, DetailView
):
    model = RendicionCuentaMensual
    template_name = "rendicioncuentasmensual_detail.html"
    context_object_name = "rendicion_cuenta_mensual"
    PERMISSION_TERRITORIAL = "rendicioncuentasmensual.manage_territorial_stage"
    PERMISSION_REVISION_AUDITORIA = (
        "rendicioncuentasmensual.manage_auditoria_review_stage"
    )
    PERMISSION_AUDITORIA = "rendicioncuentasmensual.manage_auditoria_stage"
    PERMISSION_REGULARIZACION = "rendicioncuentasmensual.manage_regularizacion_stage"
    PERMISSION_CAMBIAR_ESTADO_REVISION = (
        "rendicioncuentasmensual.change_review_stage_state"
    )

    @staticmethod
    def format_validation_error(error):
        if hasattr(error, "message_dict"):
            messages_list = []
            for value in error.message_dict.values():
                if isinstance(value, (list, tuple)):
                    messages_list.extend(str(item) for item in value)
                else:
                    messages_list.append(str(value))
            return " ".join(messages_list)
        if hasattr(error, "messages"):
            return " ".join(str(item) for item in error.messages)
        return str(error)

    @classmethod
    def _user_can_review_documentos(cls, user, rendicion=None):
        puede_territorial = cls._user_can_territorial(user)
        puede_revision_auditoria = cls._user_can_revision_auditoria(user)
        if not puede_territorial and not puede_revision_auditoria:
            return False
        if rendicion is None:
            return True
        if rendicion.subestado_proceso != RendicionCuentaMensual.SUBESTADO_EN_CURSO:
            return False
        if (
            rendicion.etapa_proceso
            == RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION
        ):
            return puede_territorial
        if rendicion.etapa_proceso == RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA:
            return puede_revision_auditoria
        return False

    @classmethod
    def _user_can_territorial(cls, user):
        return user_has_permission_code(user, cls.PERMISSION_TERRITORIAL)

    @classmethod
    def _user_can_revision_auditoria(cls, user):
        return user_has_permission_code(user, cls.PERMISSION_REVISION_AUDITORIA)

    @classmethod
    def _user_can_auditoria(cls, user):
        return user_has_permission_code(user, cls.PERMISSION_AUDITORIA)

    @classmethod
    def _user_can_regularizacion(cls, user):
        return user_has_permission_code(user, cls.PERMISSION_REGULARIZACION)

    @classmethod
    def _permission_for_action(cls, accion):
        action_permissions = {
            RendicionProcesoService.ACCION_INICIAR_TERRITORIAL: cls.PERMISSION_TERRITORIAL,
            RendicionProcesoService.ACCION_FINALIZAR_TERRITORIAL: cls.PERMISSION_TERRITORIAL,
            RendicionProcesoService.ACCION_INICIAR_REVISION_AUDITORIA: cls.PERMISSION_REVISION_AUDITORIA,
            RendicionProcesoService.ACCION_FINALIZAR_REVISION_AUDITORIA: cls.PERMISSION_REVISION_AUDITORIA,
            RendicionProcesoService.ACCION_INICIAR_AUDITORIA: cls.PERMISSION_AUDITORIA,
            RendicionProcesoService.ACCION_FINALIZAR_SIN_OBSERVACIONES: cls.PERMISSION_AUDITORIA,
            RendicionProcesoService.ACCION_FINALIZAR_CON_OBSERVACIONES: cls.PERMISSION_AUDITORIA,
            RendicionProcesoService.ACCION_INICIAR_REGULARIZACION: cls.PERMISSION_REGULARIZACION,
            RendicionProcesoService.ACCION_FINALIZAR_REGULARIZACION: cls.PERMISSION_REGULARIZACION,
        }
        return action_permissions.get(accion)

    @classmethod
    def _user_can_run_action(cls, user, accion):
        return user_has_permission_code(
            user,
            cls._permission_for_action(accion),
        )

    def post(  # pylint: disable=too-many-return-statements,too-many-branches,too-many-locals,too-many-statements
        self, request, *args, **kwargs
    ):
        rendicion = self.get_object()
        is_ajax = request.headers.get("x-requested-with") == "XMLHttpRequest"
        solicitar_categoria = (request.POST.get("solicitar_categoria") or "").strip()
        if solicitar_categoria:
            puede_solicitar = (
                rendicion.subestado_proceso == RendicionCuentaMensual.SUBESTADO_EN_CURSO
                and (
                    (
                        rendicion.etapa_proceso
                        == RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION
                        and self._user_can_territorial(request.user)
                    )
                    or (
                        rendicion.etapa_proceso
                        == RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA
                        and self._user_can_revision_auditoria(request.user)
                    )
                )
            )
            if not puede_solicitar:
                raise PermissionDenied
            try:
                solicitud = RendicionCuentaMensualService.solicitar_documento_faltante(
                    rendicion=rendicion,
                    categoria=solicitar_categoria,
                    observaciones=request.POST.get("observaciones_faltante"),
                    actor=request.user,
                )
            except ValidationError as exc:
                if is_ajax:
                    return JsonResponse(
                        {
                            "success": False,
                            "message": self.format_validation_error(exc),
                        },
                        status=400,
                    )
                messages.error(request, self.format_validation_error(exc))
            else:
                if is_ajax:
                    return JsonResponse(
                        {
                            "success": True,
                            "message": "Solicitud de documento faltante registrada.",
                            "solicitud": {
                                "categoria": solicitud.categoria,
                                "observaciones": solicitud.observaciones,
                            },
                        }
                    )
                messages.success(request, "Solicitud de documento faltante registrada.")
            return HttpResponseRedirect(
                reverse("rendicioncuentasmensual_detail", kwargs={"pk": rendicion.pk})
            )
        estado_revision = (request.POST.get("estado_revision") or "").strip()
        if estado_revision:
            if not user_has_permission_code(
                request.user, self.PERMISSION_CAMBIAR_ESTADO_REVISION
            ):
                raise PermissionDenied
            etapa, _, subestado = estado_revision.partition(":")
            try:
                RendicionProcesoService.cambiar_estado_revision(
                    rendicion=rendicion,
                    etapa=etapa,
                    subestado=subestado,
                    actor=request.user,
                )
            except ValidationError as exc:
                messages.error(request, self.format_validation_error(exc))
            else:
                messages.success(request, "Estado de la rendición actualizado.")
            return HttpResponseRedirect(
                reverse("rendicioncuentasmensual_detail", kwargs={"pk": rendicion.pk})
            )
        accion_proceso = (request.POST.get("accion_proceso") or "").strip()
        if accion_proceso:
            if not self._user_can_run_action(request.user, accion_proceso):
                raise PermissionDenied
            if accion_proceso in {
                RendicionProcesoService.ACCION_INICIAR_AUDITORIA,
                RendicionProcesoService.ACCION_FINALIZAR_SIN_OBSERVACIONES,
                RendicionProcesoService.ACCION_FINALIZAR_CON_OBSERVACIONES,
            }:
                disponible = (
                    AuditoriaService.disponibles().filter(pk=rendicion.pk).exists()
                )
                messages.info(
                    request,
                    (
                        "Gestioná la Auditoría desde su pantalla específica."
                        if disponible
                        else "Esta rendición ya no admite gestionar su Auditoría."
                    ),
                )
                destino = (
                    "rendicioncuentasmensual_auditoria"
                    if disponible
                    else "rendicioncuentasmensual_detail"
                )
                return HttpResponseRedirect(
                    reverse(destino, kwargs={"pk": rendicion.pk})
                )
            form = RendicionProcesoForm(
                request.POST,
                request.FILES,
                rendicion=rendicion,
            )
            if form.is_valid():
                try:
                    RendicionProcesoService.ejecutar(
                        rendicion=rendicion,
                        accion=accion_proceso,
                        datos=form.cleaned_data,
                        actor=request.user,
                    )
                except ValidationError as exc:
                    messages.error(request, self.format_validation_error(exc))
                else:
                    messages.success(request, "Estado de la rendición actualizado.")
            else:
                messages.error(
                    request,
                    " ".join(
                        error for errores in form.errors.values() for error in errores
                    ),
                )
            return HttpResponseRedirect(
                reverse("rendicioncuentasmensual_detail", kwargs={"pk": rendicion.pk})
            )

        documento_id = request.POST.get("documento_id")
        estado = (request.POST.get("estado") or "").strip()
        observaciones = request.POST.get("observaciones")
        if not self._user_can_review_documentos(request.user, rendicion):
            if is_ajax:
                return JsonResponse(
                    {
                        "success": False,
                        "message": "No tiene permisos para revisar documentos.",
                    },
                    status=403,
                )
            raise PermissionDenied

        documento = rendicion.archivos_adjuntos.filter(
            id=documento_id,
            deleted_at__isnull=True,
        ).first()
        if not documento:
            if is_ajax:
                return JsonResponse(
                    {
                        "success": False,
                        "message": "El documento seleccionado no existe.",
                    },
                    status=404,
                )
            messages.error(request, "El documento seleccionado no existe.")
            return HttpResponseRedirect(
                reverse("rendicioncuentasmensual_detail", kwargs={"pk": rendicion.pk})
            )

        try:
            RendicionCuentaMensualService.actualizar_estado_documento_revision(
                documento=documento,
                estado=estado,
                observaciones=observaciones,
                actor=request.user,
            )
        except ValidationError as exc:
            if is_ajax:
                return JsonResponse(
                    {
                        "success": False,
                        "message": self.format_validation_error(exc),
                    },
                    status=400,
                )
            messages.error(request, self.format_validation_error(exc))
        else:
            if is_ajax:
                documento.refresh_from_db()
                rendicion.refresh_from_db()
                return JsonResponse(
                    {
                        "success": True,
                        "message": "Selección guardada. Se confirmará al finalizar la revisión.",
                        "documento": {
                            "id": documento.id,
                            "estado": documento.estado,
                            "estado_display": documento.get_estado_display(),
                            "estado_visual": documento.revision_estado
                            or documento.get_estado_visual(),
                            "estado_visual_display": (
                                documento.get_revision_estado_display()
                                if documento.revision_estado
                                else documento.get_estado_visual_display()
                            ),
                            "observaciones": documento.revision_observaciones or "",
                        },
                        "rendicion": {
                            "estado": rendicion.estado,
                            "estado_display": rendicion.get_estado_display(),
                            "puede_descargar_pdf": (
                                RendicionCuentaMensualService.modo_descarga_pdf(
                                    rendicion
                                )
                                is not None
                            ),
                            "download_url": (
                                reverse(
                                    "rendicioncuentasmensual_detail",
                                    kwargs={"pk": rendicion.pk},
                                )
                                + "descargar-pdf/"
                            ),
                        },
                    }
                )
            messages.success(
                request, "Selección guardada. Se confirmará al finalizar la revisión."
            )

        return HttpResponseRedirect(
            reverse("rendicioncuentasmensual_detail", kwargs={"pk": rendicion.pk})
        )

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        rendicion = RendicionCuentaMensualService.obtener_rendicion_cuenta_mensual(
            self.kwargs.get("pk")
        )
        context["rendicion"] = rendicion
        context["documentacion_por_categoria"] = (
            RendicionCuentaMensualService.obtener_documentacion_para_detalle(
                rendicion, incluir_borradores=True
            )
        )
        context["scope_proyecto"] = (
            RendicionCuentaMensualService.obtener_scope_proyecto(rendicion)
        )
        modo_pdf = RendicionCuentaMensualService.modo_descarga_pdf(rendicion)
        context["puede_descargar_pdf"] = modo_pdf is not None
        context["pdf_es_previsualizacion"] = (
            modo_pdf == RendicionCuentaMensualService.PDF_MODO_PREVISUALIZACION
        )
        context["puede_revisar_documentos"] = self._user_can_review_documentos(
            self.request.user, rendicion
        )
        context["puede_solicitar_faltantes"] = (
            rendicion.subestado_proceso == RendicionCuentaMensual.SUBESTADO_EN_CURSO
            and (
                (
                    rendicion.etapa_proceso
                    == RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION
                    and self._user_can_territorial(self.request.user)
                )
                or (
                    rendicion.etapa_proceso
                    == RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA
                    and self._user_can_revision_auditoria(self.request.user)
                )
            )
        )
        context["puede_revision_territorial"] = self._user_can_territorial(
            self.request.user
        )
        context["puede_revision_auditoria"] = self._user_can_revision_auditoria(
            self.request.user
        )
        context["puede_auditoria"] = self._user_can_auditoria(self.request.user)
        context["puede_regularizacion"] = (
            self._user_can_regularizacion(self.request.user)
            and rendicion.es_origen_acta
        )
        context["puede_editar_datos"] = user_has_permission_code(
            self.request.user, "rendicioncuentasmensual.edit_rendicion_data"
        )
        context["proceso_form"] = RendicionProcesoForm(rendicion=rendicion)
        context["volver_url"] = reverse("rendicioncuentasmensual_global_list")
        context["mostrar_documentacion_auditoria"] = (
            rendicion.validada is not None
            or rendicion.genera_acta_auditoria is not None
        )
        context["puede_gestionar_auditoria"] = (
            context["puede_auditoria"]
            and not rendicion.fecha_gestion_auditoria
            and not rendicion.fecha_auditada
            and rendicion.genera_acta_auditoria is not True
            and not rendicion.acta_auditoria
            and rendicion.etapa_proceso == RendicionCuentaMensual.ETAPA_AUDITORIA
            and rendicion.subestado_proceso
            in {
                RendicionCuentaMensual.SUBESTADO_PENDIENTE,
                RendicionCuentaMensual.SUBESTADO_EN_CURSO,
            }
        )
        subestados_revision = {
            RendicionCuentaMensual.SUBESTADO_PENDIENTE,
            RendicionCuentaMensual.SUBESTADO_SUBSANADO,
            RendicionCuentaMensual.SUBESTADO_EN_CURSO,
        }
        context["estados_revision_disponibles"] = (
            RendicionProcesoService.estados_revision_disponibles(rendicion)
            if user_has_permission_code(
                self.request.user, self.PERMISSION_CAMBIAR_ESTADO_REVISION
            )
            else []
        )
        context["mostrar_acciones_proceso"] = any(
            [
                bool(context["estados_revision_disponibles"]),
                context["puede_gestionar_auditoria"],
                context["puede_revision_territorial"]
                and rendicion.etapa_proceso
                == RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION
                and rendicion.subestado_proceso in subestados_revision,
                context["puede_revision_auditoria"]
                and rendicion.etapa_proceso
                == RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA
                and rendicion.subestado_proceso in subestados_revision,
                context["puede_regularizacion"]
                and (
                    (
                        rendicion.etapa_proceso
                        == RendicionCuentaMensual.ETAPA_AUDITORIA
                        and rendicion.subestado_proceso
                        == RendicionCuentaMensual.SUBESTADO_FINALIZADA_CON_OBSERVACIONES
                    )
                    or (
                        rendicion.etapa_proceso
                        == RendicionCuentaMensual.ETAPA_REGULARIZACION
                        and rendicion.subestado_proceso
                        == RendicionCuentaMensual.SUBESTADO_EN_CURSO
                    )
                ),
            ]
        )
        if context["mostrar_documentacion_auditoria"] and rendicion.etapa_proceso in {
            RendicionCuentaMensual.ETAPA_AUDITORIA,
            RendicionCuentaMensual.ETAPA_REGULARIZACION,
        }:
            context["resumenes"] = [
                {
                    "rendicion": rendicion,
                    "categorias": context["documentacion_por_categoria"],
                }
            ] + [
                {
                    "rendicion": item,
                    "categorias": RendicionCuentaMensualService.obtener_documentacion_para_detalle(
                        item
                    ),
                }
                for item in rendicion.rendiciones_incluidas.all()
            ]
        return context


class RendicionAuditoriaView(LoginRequiredMixin, View):
    template_name = "rendicioncuentasmensual_auditoria.html"

    def get(self, request, pk=None):
        if pk is None:
            seleccion = request.GET.get("rendicion")
            if seleccion:
                if not seleccion.isdecimal():
                    raise Http404
                rendicion = get_object_or_404(
                    AuditoriaService.disponibles(), pk=seleccion
                )
                return HttpResponseRedirect(
                    reverse(
                        "rendicioncuentasmensual_auditoria", kwargs={"pk": rendicion.pk}
                    )
                )
            return render(request, self.template_name, self._contexto_busqueda(request))
        rendicion = get_object_or_404(AuditoriaService.disponibles(), pk=pk)
        form = AuditoriaForm(
            rendicion=rendicion,
            initial={
                "validada": rendicion.validada,
                "genera_acta_auditoria": rendicion.genera_acta_auditoria,
            },
        )
        return self._render(request, rendicion, form)

    def _contexto_busqueda(self, request):
        busqueda_form = AuditoriaBusquedaForm.desde_parametros(request.GET)
        busqueda_realizada = busqueda_form.is_bound
        disponibles = (
            AuditoriaService.buscar(busqueda_form.cleaned_data)
            if busqueda_realizada and busqueda_form.is_valid()
            else AuditoriaService.disponibles().none()
        )
        page_obj = Paginator(
            disponibles.order_by("proyecto__codigo", "periodo_inicio", "pk"), 20
        ).get_page(request.GET.get("page"))
        return {
            "disponibles": page_obj,
            "page_obj": page_obj,
            "is_paginated": page_obj.has_other_pages(),
            "busqueda_form": busqueda_form,
            "busqueda_realizada": busqueda_realizada,
            "busqueda_valida": busqueda_realizada and not busqueda_form.errors,
            "volver_url": reverse("rendicioncuentasmensual_global_list"),
        }

    def post(self, request, pk=None):
        if pk is None:
            raise Http404
        rendicion = get_object_or_404(AuditoriaService.disponibles(), pk=pk)
        form = AuditoriaForm(request.POST, request.FILES, rendicion=rendicion)
        if form.is_valid():
            try:
                rendicion = AuditoriaService.guardar(
                    rendicion=rendicion, datos=form.cleaned_data, actor=request.user
                )
            except ValidationError as error:
                form.add_error(
                    None,
                    RendicionCuentaMensualDetailView.format_validation_error(error),
                )
            else:
                messages.success(request, AuditoriaService.mensaje_guardado(rendicion))
                return HttpResponseRedirect(
                    reverse(
                        "rendicioncuentasmensual_detail", kwargs={"pk": rendicion.pk}
                    )
                )
        return self._render(request, rendicion, form)

    def _render(self, request, rendicion, form):
        return render(
            request, self.template_name, self._contexto(request, rendicion, form)
        )

    def _contexto(self, request, rendicion, form):
        volver_a_busqueda = request.GET.get("origen") == "busqueda"
        volver_url = (
            reverse("rendicioncuentasmensual_auditoria_nueva")
            if volver_a_busqueda
            else reverse("rendicioncuentasmensual_detail", kwargs={"pk": rendicion.pk})
        )
        candidatas = RendicionCuentaMensualService.rendiciones_elegibles_para_auditoria(
            rendicion
        )
        resumenes = [
            {
                "rendicion": item,
                "categorias": RendicionCuentaMensualService.obtener_documentacion_para_detalle(
                    item
                ),
            }
            for item in [rendicion, *candidatas]
        ]
        return {
            "rendicion": rendicion,
            "form": form,
            "scope_proyecto": RendicionCuentaMensualService.obtener_scope_proyecto(
                rendicion
            ),
            "resumenes": resumenes,
            "volver_url": volver_url,
            "volver_a_busqueda": volver_a_busqueda,
            "volver_transitoria": True,
        }


class RendicionCuentaMensualDownloadPdfView(LoginRequiredMixin, DetailView):
    model = RendicionCuentaMensual
    MESES_ARCHIVO = (
        "",
        "ENE",
        "FEB",
        "MAR",
        "ABR",
        "MAY",
        "JUN",
        "JUL",
        "AGO",
        "SEP",
        "OCT",
        "NOV",
        "DIC",
    )

    @staticmethod
    def _normalizar_parte_nombre(value, fallback):
        value = str(value or "").strip()
        normalizado = re.sub(r"[^A-Za-z0-9.]+", "_", value).strip("_.")
        return normalizado or fallback

    @classmethod
    def construir_nombre_archivo(cls, rendicion):
        if not hasattr(rendicion, "periodo_inicio") and not hasattr(rendicion, "anio"):
            return f"rendicion-{rendicion.numero_rendicion or rendicion.id}.pdf"

        proyecto = getattr(
            getattr(rendicion, "proyecto", None), "codigo", ""
        ) or getattr(getattr(rendicion, "comedor", None), "codigo_de_proyecto", "")
        proyecto = cls._normalizar_parte_nombre(proyecto, "SIN_PROYECTO")
        convenio = cls._normalizar_parte_nombre(
            getattr(rendicion, "convenio", None), "SIN_CONVENIO"
        )
        numero = rendicion.numero_rendicion or rendicion.id
        periodo_inicio = getattr(rendicion, "periodo_inicio", None)
        mes = periodo_inicio.month if periodo_inicio else getattr(rendicion, "mes", 0)
        anio = (
            periodo_inicio.year
            if periodo_inicio
            else getattr(rendicion, "anio", "SIN-ANIO")
        )
        mes_archivo = cls.MESES_ARCHIVO[mes] if mes in range(1, 13) else "MES"
        return f"{proyecto}-{convenio}-RENDICION_{numero}-{mes_archivo}{anio}.pdf"

    def get(self, request, *args, **kwargs):
        """Entrega el PDF ya generado; la generación la dispara la solicitud."""
        rendicion = _get_rendicion_en_alcance(self.kwargs.get("pk"), request.user)
        detalle_url = reverse(
            "rendicioncuentasmensual_detail", kwargs={"pk": rendicion.pk}
        )
        try:
            solicitud = services_pdf_descarga.obtener_pdf_vigente(rendicion)
        except ValidationError as exc:
            messages.error(
                request,
                RendicionCuentaMensualDetailView.format_validation_error(exc),
            )
            return HttpResponseRedirect(detalle_url)

        if solicitud is None:
            messages.info(
                request,
                "El PDF todavía no está listo. Generalo desde el botón del "
                "detalle y esperá a que termine.",
            )
            return HttpResponseRedirect(detalle_url)

        es_previsualizacion = (
            RendicionCuentaMensualService.modo_descarga_pdf(rendicion)
            == RendicionCuentaMensualService.PDF_MODO_PREVISUALIZACION
        )
        return FileResponse(
            solicitud.archivo.open("rb"),
            as_attachment=True,
            filename=("PREVISUALIZACION-" if es_previsualizacion else "")
            + self.construir_nombre_archivo(rendicion),
            content_type="application/pdf",
        )


def _pdf_descarga_payload(rendicion, solicitud):
    if solicitud is None:
        return {"estado": "sin_solicitar", "mensaje": ""}
    payload = {"estado": solicitud.estado, "mensaje": solicitud.error}
    if solicitud.estado == solicitud.ESTADO_LISTO:
        payload["url_descarga"] = reverse(
            "rendicioncuentasmensual_download_pdf", kwargs={"pk": rendicion.pk}
        )
    return payload


class RendicionPdfDescargaSolicitarView(LoginRequiredMixin, View):
    """Encola la generación del PDF consolidado (o reutiliza la vigente)."""

    def post(self, request, *args, **kwargs):
        rendicion = _get_rendicion_en_alcance(self.kwargs.get("pk"), request.user)
        try:
            solicitud = services_pdf_descarga.solicitar_pdf_descarga(
                rendicion, request.user
            )
        except ValidationError as exc:
            return JsonResponse(
                {
                    "estado": "error",
                    "mensaje": RendicionCuentaMensualDetailView.format_validation_error(
                        exc
                    ),
                },
                status=400,
            )
        return JsonResponse(_pdf_descarga_payload(rendicion, solicitud))


class RendicionPdfDescargaEstadoView(LoginRequiredMixin, View):
    """Estado de la generación del PDF consolidado, para el polling del detalle."""

    def get(self, request, *args, **kwargs):
        rendicion = _get_rendicion_en_alcance(self.kwargs.get("pk"), request.user)
        solicitud = services_pdf_descarga.obtener_estado_pdf_descarga(rendicion)
        return JsonResponse(_pdf_descarga_payload(rendicion, solicitud))


class RendicionDocumentoVerView(LoginRequiredMixin, View):
    def get(self, request, *args, **kwargs):
        documento = get_object_or_404(
            DocumentacionAdjunta.objects.select_related(
                "rendicion_cuenta_mensual"
            ).filter(deleted_at__isnull=True),
            pk=self.kwargs["pk"],
        )
        if not documento.rendicion_cuenta_mensual:
            raise Http404
        _validar_alcance_rendicion(documento.rendicion_cuenta_mensual, request.user)

        try:
            archivo = documento.archivo.open("rb")
        except (FileNotFoundError, OSError, ValueError) as exc:
            raise Http404("El archivo del documento no está disponible.") from exc

        RendicionCuentaMensualService.registrar_visualizacion_documento(
            documento=documento,
            actor=request.user,
        )
        return FileResponse(
            archivo,
            as_attachment=False,
            filename=os.path.basename(documento.archivo.name),
        )


class RendicionCuentaMensualCreateView(LoginRequiredMixin, CreateView):
    model = RendicionCuentaMensual
    template_name = "rendicioncuentasmensual_form.html"
    form_class = RendicionCuentaMensualForm

    def form_valid(self, form):
        comedor_id = self.kwargs.get("comedor_id")
        comedor = ComedorService.get_scoped_comedor_or_404(
            comedor_id, self.request.user
        )

        rendicion = form.save(commit=False)
        rendicion.comedor = comedor
        if self.request.user.is_authenticated:
            rendicion.usuario_creador = self.request.user
            rendicion.usuario_ultima_modificacion = self.request.user
        rendicion.save()

        archivos = self.request.FILES.getlist("archivo")
        for archivo_enviado in archivos:
            doc_adjunta = DocumentacionAdjunta.objects.create(
                nombre=archivo_enviado.name,
                archivo=archivo_enviado,
            )
            rendicion.archivos_adjuntos.add(doc_adjunta)

        return super().form_valid(form)

    def get_success_url(self):
        return reverse_lazy(
            "rendicioncuentasmensual_list",
            kwargs={"comedor_id": self.kwargs.get("comedor_id")},
        )

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        comedor_id = self.kwargs.get("comedor_id")
        context["comedorid"] = comedor_id
        context["documentacion_adjunta_form"] = DocumentacionAdjuntaForm()
        return context


class RendicionCuentaMensualUpdateView(
    RendicionEnAlcanceMixin, LoginRequiredMixin, UpdateView
):
    model = RendicionCuentaMensual
    template_name = "rendicioncuentasmensual_datos_form.html"
    form_class = RendicionDatosForm

    def dispatch(self, request, *args, **kwargs):
        if not user_has_permission_code(
            request.user, "rendicioncuentasmensual.edit_rendicion_data"
        ):
            raise PermissionDenied
        return super().dispatch(request, *args, **kwargs)

    @transaction.atomic
    def post(self, request, *args, **kwargs):
        # La validación de datos generales toma el bloqueo de numeración, así que
        # validar y guardar tienen que compartir transacción para que proteja algo.
        return super().post(request, *args, **kwargs)

    def form_valid(self, form):
        rendicion = self.get_object()
        form.instance.comedor = rendicion.comedor
        form.instance.usuario_creador = rendicion.usuario_creador
        if self.request.user.is_authenticated:
            form.instance.usuario_ultima_modificacion = self.request.user
        form.instance.ultima_modificacion = rendicion.ultima_modificacion
        form.instance.fecha_creacion = rendicion.fecha_creacion
        # El período puede quedar nulo en rendiciones históricas: solo se
        # recalculan mes y año cuando efectivamente hay fecha de inicio.
        periodo_inicio = form.cleaned_data.get("periodo_inicio")
        if periodo_inicio:
            form.instance.mes = periodo_inicio.month
            form.instance.anio = periodo_inicio.year
        return super().form_valid(form)

    def get_success_url(self):
        return reverse_lazy(
            "rendicioncuentasmensual_detail", kwargs={"pk": self.object.pk}
        )

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        context["form"] = context.get("form") or RendicionDatosForm(
            instance=self.object
        )
        return context


class RendicionCuentaMensualDeleteView(
    RendicionEnAlcanceMixin,
    SoftDeleteDeleteViewMixin,
    LoginRequiredMixin,
    DeleteView,
):
    model = RendicionCuentaMensual
    template_name = "rendicioncuentasmensual_confirm_delete.html"
    success_message = "Rendición dada de baja correctamente."

    def get_success_url(self):
        return reverse_lazy(
            "rendicioncuentasmensual_list",
            kwargs={"comedor_id": self.object.comedor.id},
        )
