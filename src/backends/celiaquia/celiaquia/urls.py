from functools import wraps

from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.http import Http404, JsonResponse
from django.urls import path
from celiaquia.decorators import permisos_con_sesion
from celiaquia import (
    canonical_cupos,
    canonical_expediente_detail,
    canonical_expediente_form,
    canonical_pagos,
    canonical_tablero,
)
from celiaquia.canonical_expedientes import canonical_expedientes
from celiaquia.models import Expediente, ExpedienteCiudadano
from celiaquia.permissions import bloquear_expediente, exigir_expediente_modificable
from celiaquia.scope import scope_expedientes

from celiaquia.views.expediente_subsanacion import (
    ExpedienteConfirmSubsanacionView,
)
from celiaquia.views.pago import (
    PagoExpedienteCreateView,
    PagoExpedienteExportView,
    PagoNominaExportActualView,
)
from celiaquia.views.expediente import (
    ExpedienteDeleteView,
    ExpedienteFinalizacionView,
    ExpedienteExcelMasivoDownloadView,
    ExpedientePreviewExcelView,
    ExpedientePlantillaExcelView,
    ExpedienteImportView,
    AsignarTecnicoView,
    CrearLegajosView,
    ProcesarExpedienteView,
    RecepcionarExpedienteView,
    RevisarLegajoView,
    CorregirEvaluacionView,
    ExpedienteNominaSintysExportView,
    SubirCruceExcelView,
    LocalidadesLookupView,
    ActualizarRegistroErroneoView,
    ReprocesarRegistrosErroneosView,
    EliminarRegistroErroneoView,
)
from celiaquia.views.confirm_envio import ExpedienteConfirmView
from celiaquia.views.subsanacion import SubsanacionRespuestaUploadView
from celiaquia.views.legajo import (
    LegajoArchivoUploadView,
    LegajoSubsanarView,
    LegajoEliminarView,
)
from celiaquia.views.legajo_editar import EditarLegajoView
from celiaquia.views.validacion_renaper import ValidacionRenaperView
from celiaquia.views.respuesta_subsanacion_renaper import (
    RespuestaSubsanacionRenaperView,
)
from celiaquia.views.cupo import (
    CupoBajaLegajoView,
    CupoReactivarLegajoView,
    CupoSuspenderLegajoView,
)
from celiaquia.views.padron_final_export import ExpedientePadronFinalExportView
from celiaquia.views.comentarios import (
    LegajoComentarioCreateView,
    LegajoComentarioListView,
    LegajoMotivoPreviewView,
)


def _proteger_escritura(vista, *, expediente_kwarg="pk", cupo=False):
    """Serializa las escrituras web del expediente con su cierre/reapertura."""

    @wraps(vista)
    def protegida(request, *args, **kwargs):
        if request.method not in {"POST", "PUT", "PATCH", "DELETE"} or (
            not request.user.is_authenticated
        ):
            return vista(request, *args, **kwargs)
        with transaction.atomic():
            if cupo:
                expediente_id = (
                    ExpedienteCiudadano.objects.filter(pk=kwargs["legajo_id"])
                    .values_list("expediente_id", flat=True)
                    .first()
                )
                if expediente_id is None:
                    return vista(request, *args, **kwargs)
            else:
                expediente_id = kwargs[expediente_kwarg]
            # Las vistas conservan sus reglas de autorización y de alcance.
            # No revelar que un expediente fuera de alcance está finalizado.
            try:
                expediente = bloquear_expediente(expediente_id)
            except Http404:
                # Conservar el contrato de la vista, como el borrado idempotente.
                return vista(request, *args, **kwargs)
            try:
                exigir_expediente_modificable(request.user, expediente)
            except PermissionDenied as exc:
                if not scope_expedientes(
                    Expediente.objects.filter(pk=expediente_id), request.user
                ).exists():
                    raise Http404 from exc
                return JsonResponse({"success": False, "error": str(exc)}, status=403)
            return vista(request, *args, **kwargs)

    return protegida


urlpatterns = [
    path(
        "expedientes/<int:pk>/legajos/<int:legajo_id>/revisar/",
        _proteger_escritura(RevisarLegajoView.as_view()),
        name="legajo_revisar",
    ),
    path(
        "expedientes/<int:pk>/legajos/<int:legajo_id>/corregir-evaluacion/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(CorregirEvaluacionView.as_view())
        ),
        name="legajo_corregir_evaluacion",
    ),
    path(
        "expedientes/<int:pk>/legajos/<int:legajo_id>/subsanar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(LegajoSubsanarView.as_view())
        ),
        name="legajo_subsanar",
    ),
    path(
        "expedientes/<int:pk>/legajos/<int:legajo_id>/validar-renaper/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(ValidacionRenaperView.as_view())
        ),
        name="legajo_validar_renaper",
    ),
    path(
        "expedientes/<int:pk>/ciudadanos/<int:legajo_id>/respuesta-subsanacion-renaper/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(RespuestaSubsanacionRenaperView.as_view())
        ),
        name="respuesta_subsanacion_renaper",
    ),
    path(
        "expedientes/",
        permisos_con_sesion(["celiaquia.view_expediente"])(canonical_expedientes),
        name="expediente_list",
    ),
    path(
        "expedientes/nuevo/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            canonical_expediente_form.expediente_nuevo
        ),
        name="expediente_create",
    ),
    path(
        "expedientes/preview_excel/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            ExpedientePreviewExcelView.as_view()
        ),
        name="expediente_preview_excel",
    ),
    path(
        "expedientes/plantilla_excel/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            ExpedientePlantillaExcelView.as_view()
        ),
        name="expediente_plantilla_excel",
    ),
    path(
        "expedientes/localidades_lookup/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            LocalidadesLookupView.as_view()
        ),
        name="expediente_localidades_lookup",
    ),
    path(
        "expedientes/<int:pk>/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            canonical_expediente_detail.expediente_detalle
        ),
        name="expediente_detail",
    ),
    path(
        "expedientes/<int:pk>/finalizar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            ExpedienteFinalizacionView.as_view()
        ),
        name="expediente_finalizar",
    ),
    path(
        "expedientes/<int:pk>/reabrir/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            ExpedienteFinalizacionView.as_view(reapertura=True)
        ),
        name="expediente_reabrir",
    ),
    path(
        "expedientes/<int:pk>/editar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(canonical_expediente_form.expediente_editar)
        ),
        name="expediente_update",
    ),
    path(
        "expedientes/<int:pk>/excel-masivo/descargar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            ExpedienteExcelMasivoDownloadView.as_view()
        ),
        name="expediente_excel_masivo_descargar",
    ),
    path(
        "expedientes/<int:pk>/eliminar/",
        _proteger_escritura(ExpedienteDeleteView.as_view()),
        name="expediente_delete",
    ),
    path(
        "expedientes/<int:pk>/importar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(ExpedienteImportView.as_view())
        ),
        name="expediente_import",
    ),
    path(
        "expedientes/<int:pk>/procesar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(ProcesarExpedienteView.as_view())
        ),
        name="expediente_procesar",
    ),
    path(
        "expedientes/<int:pk>/crear-legajos/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(CrearLegajosView.as_view())
        ),
        name="crear_legajos",
    ),
    path(
        "expedientes/<int:pk>/confirmar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(ExpedienteConfirmView.as_view())
        ),
        name="expediente_confirm",
    ),
    path(
        "expedientes/<int:expediente_id>/ciudadanos/<int:pk>/archivo/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(
                LegajoArchivoUploadView.as_view(), expediente_kwarg="expediente_id"
            )
        ),
        name="legajo_archivo_upload",
    ),
    path(
        "expedientes/<int:pk>/recepcionar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(RecepcionarExpedienteView.as_view())
        ),
        name="expediente_recepcionar",
    ),
    path(
        "expedientes/<int:pk>/asignar-tecnico/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(AsignarTecnicoView.as_view())
        ),
        name="expediente_asignar_tecnico",
    ),
    path(
        "expedientes/<int:pk>/exportar-nomina-sintys/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            ExpedienteNominaSintysExportView.as_view()
        ),
        name="expediente_nomina_sintys_export",
    ),
    path(
        "expedientes/<int:pk>/cruce-cuit/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(SubirCruceExcelView.as_view())
        ),
        name="expediente_cruce_cuit",
    ),
    path(
        "expedientes/<int:pk>/cruce/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(SubirCruceExcelView.as_view())
        ),
        name="expediente_subir_cruce",
    ),
    path(
        "cupos/",
        permisos_con_sesion(["celiaquia.view_cupo_dashboard"])(canonical_cupos.cupos),
        name="cupo_dashboard",
    ),
    path(
        "tablero/",
        canonical_tablero.tablero,
        name="celiaquia_tablero",
    ),
    path(
        "cupos/provincia/<int:provincia_id>/",
        permisos_con_sesion(["celiaquia.view_cupo_dashboard"])(
            canonical_cupos.cupo_provincia
        ),
        name="cupo_provincia_detail",
    ),
    path(
        "cupos/provincia/<int:provincia_id>/legajo/<int:legajo_id>/baja/",
        permisos_con_sesion(["celiaquia.view_cupo_dashboard"])(
            _proteger_escritura(CupoBajaLegajoView.as_view(), cupo=True)
        ),
        name="cupo_legajo_baja",
    ),
    path(
        "cupos/provincia/<int:provincia_id>/legajo/<int:legajo_id>/suspender/",
        permisos_con_sesion(["celiaquia.view_cupo_dashboard"])(
            _proteger_escritura(CupoSuspenderLegajoView.as_view(), cupo=True)
        ),
        name="cupo_legajo_suspender",
    ),
    path(
        "expedientes/<int:pk>/confirmar-subsanacion/",
        _proteger_escritura(ExpedienteConfirmSubsanacionView.as_view()),
        name="expediente_confirm_subsanacion",
    ),
    path(
        "cupo/<int:provincia_id>/legajo/<int:legajo_id>/reactivar/",
        permisos_con_sesion(["celiaquia.view_cupo_dashboard"])(
            _proteger_escritura(CupoReactivarLegajoView.as_view(), cupo=True)
        ),
        name="cupo_legajo_reactivar",
    ),
    path(
        "pagos/provincia/<int:provincia_id>/",
        permisos_con_sesion(["celiaquia.view_cupo_dashboard"])(canonical_pagos.pagos),
        name="pago_expediente_list",
    ),
    path(
        "pagos/provincia/<int:provincia_id>/crear/",
        permisos_con_sesion(["celiaquia.view_cupo_dashboard"])(
            PagoExpedienteCreateView.as_view()
        ),
        name="pago_expediente_create",
    ),
    path(
        "pagos/expediente/<int:pago_id>/",
        permisos_con_sesion(["celiaquia.view_cupo_dashboard"])(
            canonical_pagos.pago_detalle
        ),
        name="pago_expediente_detail",
    ),
    path(
        "pagos/expediente/<int:pago_id>/exportar/",
        permisos_con_sesion(["celiaquia.view_cupo_dashboard"])(
            PagoExpedienteExportView.as_view()
        ),
        name="pago_expediente_export",
    ),
    path(
        "pagos/expediente/<int:pago_id>/exportar-nomina-actual/",
        permisos_con_sesion(["celiaquia.view_cupo_dashboard"])(
            PagoNominaExportActualView.as_view()
        ),
        name="pago_nomina_export_actual",
    ),
    path(
        "expedientes/<int:pk>/registros-erroneos/<int:registro_id>/actualizar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(ActualizarRegistroErroneoView.as_view())
        ),
        name="registro_erroneo_actualizar",
    ),
    path(
        "expedientes/<int:pk>/registros-erroneos/reprocesar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(ReprocesarRegistrosErroneosView.as_view())
        ),
        name="registros_erroneos_reprocesar",
    ),
    path(
        "expedientes/<int:pk>/registros-erroneos/<int:registro_id>/eliminar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(EliminarRegistroErroneoView.as_view())
        ),
        name="registro_erroneo_eliminar",
    ),
    path(
        "expedientes/<int:pk>/legajos/<int:legajo_id>/eliminar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(LegajoEliminarView.as_view())
        ),
        name="legajo_eliminar",
    ),
    path(
        "expedientes/<int:pk>/legajos/<int:legajo_id>/editar/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(EditarLegajoView.as_view())
        ),
        name="legajo_editar",
    ),
    path(
        "expedientes/<int:pk>/legajos/<int:legajo_id>/subsanacion/responder/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(SubsanacionRespuestaUploadView.as_view())
        ),
        name="subsanacion_responder",
    ),
    path(
        "expedientes/<int:expediente_id>/padron-final/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            ExpedientePadronFinalExportView.as_view()
        ),
        name="expediente_padron_final_export",
    ),
    path(
        "expedientes/<int:expediente_id>/legajos/<int:legajo_id>/comentarios/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            LegajoComentarioListView.as_view()
        ),
        name="legajo_comentarios_list",
    ),
    path(
        "expedientes/<int:expediente_id>/legajos/<int:legajo_id>/comentarios/crear/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            _proteger_escritura(
                LegajoComentarioCreateView.as_view(), expediente_kwarg="expediente_id"
            )
        ),
        name="legajo_comentario_create",
    ),
    path(
        "expedientes/<int:expediente_id>/legajos/<int:legajo_id>/motivo-preview/",
        permisos_con_sesion(["celiaquia.view_expediente"])(
            LegajoMotivoPreviewView.as_view()
        ),
        name="legajo_motivo_preview",
    ),
]
