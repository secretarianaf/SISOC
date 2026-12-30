import { accountRoute } from "./account";
import { acompanamientosRoute } from "./acompanamientos";
import { comedoresRoute } from "./comedores";
import { comedorBajaRoute } from "./comedorBaja";
import { comedorFichaRoute } from "./comedorFicha";
import { comedorFormRoute } from "./comedorForm";
import { comedorConvenioRoute } from "./comedorConvenio";
import { comedorTarjetaRoute } from "./comedorTarjeta";
import { comedorNominaRoute } from "./comedorNomina";
import { comedorAsistenciaHistorialRoute } from "./comedorAsistenciaHistorial";
import { comedorCertificacionesRoute } from "./comedorCertificaciones";
import { comedorTransaccionesRoute } from "./comedorTransacciones";
import { actividadesPnudRoute } from "./actividadesPnud";
import { admisionesTemplatesRoute } from "./admisionesTemplates";
import { admisionesTemplatesFormRoute } from "./admisionesTemplatesForm";
import { admisionesTemplatesVersionRoute } from "./admisionesTemplatesVersion";
import { admisionesInformeDetalleRoute } from "./admisionesInformeDetalle";
import { admisionesInformeComplementarioRoute } from "./admisionesInformeComplementario";
import { admisionesInformeEditorRoute } from "./admisionesInformeEditor";
import { admisionesLegalesRoute } from "./admisionesLegales";
import { admisionesSeguimientoRoute } from "./admisionesSeguimiento";
import { businessRoute } from "./business";
import { categoriasRoute } from "./categorias";
import { coreArquitecturaRoute } from "./coreArquitectura";
import { coreNovedadesRoute } from "./coreNovedades";
import { corePapeleraRoute } from "./corePapelera";
import { corePapeleraRestaurarRoute } from "./corePapeleraRestaurar";
import { coreProgramaBajaRoute } from "./coreProgramaBaja";
import { coreProgramaFormRoute } from "./coreProgramaForm";
import { coreProgramasRoute } from "./coreProgramas";
import { ciudadano360Route } from "./ciudadano360";
import { ciudadanoBajaRoute } from "./ciudadanoBaja";
import { ciudadanoFamiliarRoute } from "./ciudadanoFamiliar";
import { ciudadanoColaRevisionRoute } from "./ciudadanoColaRevision";
import { ciudadanoListadoRoute } from "./ciudadanoListado";
import { ciudadanoFamiliarEliminarRoute } from "./ciudadanoFamiliarEliminar";
import { ciudadanoFormRoute } from "./ciudadanoForm";
import { ciudadanoImportacionLoteRoute, ciudadanoImportacionRoute } from "./ciudadanoImportacion";
import { auditoriaEventoRoute } from "./auditoriaEvento";
import { auditoriaListadoRoute, ciudadanoHistorialRoute } from "./ciudadanoHistorial";
import { cdiCentroDetalleRoute } from "./cdiCentroDetalle";
import { cdiFormularioCalidadRoute } from "./cdiFormularioCalidad";
import { cdiCentroFormRoute } from "./cdiCentroForm";
import { cdiDocumentacionRoute } from "./cdiDocumentacion";
import { cdiCentrosRoute } from "./cdiCentros";
import { cdiIntervencionFormRoute } from "./cdiIntervencionForm";
import { cdiNominaRoute } from "./cdiNomina";
import { cdiNominaListaRoute } from "./cdiNominaLista";
import { cdiNominaAsistenciaRoute } from "./cdiNominaAsistencia";
import { cdiNominaFormularioRoute } from "./cdiNominaFormulario";
import { cdiBajasRoute } from "./cdiBajas";
import { cdiObservacionesRoute } from "./cdiObservaciones";
import { cdiTrabajadorRoute } from "./cdiTrabajadores";
import { cdiTrabajadorFormRoute } from "./cdiTrabajadoresForm";
import { cdiFormulariosListaRoute, cdiFormularioDetalleRoute } from "./cdiFormularios";
import { cdiFormularioFormRoute } from "./cdiFormulariosForm";
import { comedorIntervencionesRoute } from "./comedorIntervenciones";
import { comedorObservacionesRoute } from "./comedorObservaciones";
import { comedorColaboradoresRoute } from "./comedorColaboradores";
import { comedorActividadesRoute } from "./comedorActividades";
import { comedorCursosRoute } from "./comedorCursos";
import { comedorDuplaAsignarRoute } from "./comedorDuplaAsignar";
import { comedorNominaCrearRoute } from "./comedorNominaCrear";
import { comedorNominaBajaRoute } from "./comedorNominaBaja";
import { cdiReportesRoute } from "./cdiReportes";
import { cdfActividadFormRoute } from "./cdfActividadForm";
import { cdfActividadListRoute } from "./cdfActividadList";
import { cdfActividadRoute } from "./cdfActividades";
import { cdfAsistenciaRoute } from "./cdfAsistencia";
import { cdiDestinatarioFormRoute } from "./cdiDestinatarioForm";
import { cdiUsuariosGenerarRoute } from "./cdiUsuariosGenerar";
import { cdfBeneficiariosRoute } from "./cdfBeneficiarios";
import { cdfInformeCabalRoute } from "./cdfInformeCabal";
import { cdfCargaMasivaRoute } from "./cdfCargaMasiva";
import { cdfParticipantesRoute } from "./cdfParticipantes";
import { cdfCentroFormRoute } from "./cdfCentroForm";
import { cdfCentrosRoute } from "./cdfCentros";
import { datacalleCasosRoute } from "./datacalleCasos";
import { datacalleRelevamientosRoute } from "./datacalleRelevamientos";
import { dispositivosRoute } from "./dispositivos";
import { dispositivoFormRoute } from "./dispositivoForm";
import { dispositivoEliminarRoute } from "./dispositivoEliminar";
import { cdfCentroUsuarioRoute } from "./cdfCentroUsuario";
import { dashboardRoute, dashboardTableroRoute } from "./dashboardTableros";
import { duplasRoute } from "./duplas";
import { encuestasFormularioRoute } from "./encuestasFormulario";
import { encuestasListaRoute } from "./encuestasLista";
import { encuestasResultadosRoute } from "./encuestasResultados";
import { encuestasRevisionRoute } from "./encuestasRevision";
import { encuestasSegmentacionRoute } from "./encuestasSegmentacion";
import { expedientesPagosRoute } from "./expedientesPagos";
import { importarExpedientesRoute } from "./importarExpedientes";
import { rendicionFinalRoute } from "./rendicionFinal";
import { rendicionMensualRoute } from "./rendicionMensual";
import { rendicionMensualPorComedorRoute } from "./rendicionMensualPorComedor";
import { rendicionMensualDetalleRoute } from "./rendicionMensualDetalle";
import { rendicionMensualFormRoute } from "./rendicionMensualForm";
import { rendicionMensualAuditoriaRoute } from "./rendicionMensualAuditoria";
import { comunicadosRoute } from "./comunicados";
import { comunicadosMailingRoute } from "./comunicadosMailing";
import { organizacionConvenioRoute } from "./organizacionConvenio";
import { organizacionDocumentosRoute } from "./organizacionDocumentos";
import { organizacionFirmantesRoute } from "./organizacionFirmantes";
import { organizacionRendicionesRoute } from "./organizacionRendiciones";
import { organizacionesRoute } from "./organizaciones";
import { relevamientosRoute } from "./relevamientos";
import { relevamientosActasRoute } from "./relevamientosActas";
import { relevamientosFormsRoute } from "./relevamientosForms";
import { relevamientosSeguimientosRoute } from "./relevamientosSeguimientos";
import { duplasFormRoute } from "./duplasFormRoute";
import { groupsRoute } from "./groups";
import { inicioRoute } from "./inicio";
import { insumosRoute } from "./insumos";
import { inspeccionesActaDetalleRoute } from "./inspeccionesActaDetalle";
import { inspeccionesActasRoute } from "./inspeccionesActas";
import { inspeccionesAsignacionesRoute } from "./inspeccionesAsignaciones";
import { inspeccionesEscuelasRoute } from "./inspeccionesEscuelas";
import { inspeccionesImportacionRoute } from "./inspeccionesImportacion";
import { inspeccionesTableroRoute } from "./inspeccionesTablero";
import { loginRoute } from "./login";
import { montosRoute } from "./montos";
import { ocrRoute } from "./ocr";
import { pasRoute } from "./pas";
import { pasInformesRoute } from "./pasInformes";
import { pasCrucesRoute } from "./pasCruces";
import { pasInformesGenerarRoute } from "./pasInformesGenerar";
import { pasTitularesImportarRoute } from "./pasTitularesImportar";
import { pasPersonaFormRoute } from "./pasPersonaForm";
import { passwordChangeRoute } from "./passwordChange";
import { passwordResetRoute } from "./passwordReset";
import { requiredPasswordRoute } from "./requiredPassword";
import { bulkCredentialsRoute } from "./bulkCredentials";
import { userImportRoute } from "./userImport";
import { usuariosRoute } from "./usuarios";
import { vatAsistenciaRoute } from "./vatAsistencia";
import { vatInscripcionOfertaRoute } from "./vatInscripcionOferta";
import { vatInscripcionOfertaFormRoute } from "./vatInscripcionOfertaForm";
import { vatContactosRoute } from "./vatContactos";
import { vatContactosFormRoute } from "./vatContactosForm";
import { vatUbicacionesRoute } from "./vatUbicaciones";
import { vatUbicacionesFormRoute } from "./vatUbicacionesForm";
import { vatIdentificadoresFormRoute } from "./vatIdentificadoresForm";
import { vatIdentificadoresRoute } from "./vatIdentificadores";
import { vatModalidadInstitucionalRoute } from "./vatModalidadInstitucional";
import { vatModalidadInstitucionalFormRoute } from "./vatModalidadInstitucionalForm";
import { vatCentrosUsuarioRoute } from "./vatCentrosUsuario";
import { vatCentrosBajaRoute } from "./vatCentrosBaja";
import { vatCentrosListaRoute } from "./vatCentrosLista";
import { vatCentrosDetalleRoute } from "./vatCentrosDetalle";
import { vatCentrosFormularioRoute } from "./vatCentrosFormulario";
import { vatCatalogosRoute } from "./vatCatalogos";
import { vatCatalogosFormRoute } from "./vatCatalogosForm";
import { vatBuscadorCiudadanoRoute } from "./vatBuscadorCiudadano";
import { vatComisionDetalleRoute } from "./vatComisionDetalle";
import { vatComisionHorarioFormRoute } from "./vatComisionHorarioForm";
import { vatComisionFormRoute } from "./vatComisionForm";
import { vatComisionWizardRoute } from "./vatComisionWizard";
import { vatOfertaRoute } from "./vatOferta";
import { vatCursoDetalleRoute } from "./vatCursoDetalle";
import { vatOfertaFormRoute } from "./vatOfertaForm";
import { vatCursoFormRoute } from "./vatCursoForm";
import { vatEvaluacionesRoute } from "./vatEvaluaciones";
import { vatEvaluacionesFormRoute } from "./vatEvaluacionesForm";
import { vatInscripcionRoute } from "./vatInscripcion";
import { vatInscripcionFormRoute } from "./vatInscripcionForm";
import { vatParametriaDetalleRoute } from "./vatParametriaDetalle";
import { vatReporteRoute } from "./vatReporte";
import { vatResultadosRoute } from "./vatResultados";
import { vatResultadosFormRoute } from "./vatResultadosForm";
import { vatVouchersFormRoute } from "./vatVouchersForm";
import { vatVouchersRoute } from "./vatVouchers";
import { vatPlanesFormRoute } from "./vatPlanesForm";
import { vatPlanesRoute } from "./vatPlanes";
import { vatComisionHorariosRoute } from "./vatComisionHorarios";
import { vatComisionListaRoute } from "./vatComisionLista";
import { withSituacionCalleShell } from "./situacionCalle/SituacionCalleShell";
import type { RouteDefinition, ShellRouteDefinition } from "./types";

export type { RouteDefinition, ShellRouteDefinition } from "./types";

/**
 * Pages inside the business shell, checked in order. `insumosRoute` matches
 * every path, so it must stay last.
 */
export const SHELL_ROUTES: ShellRouteDefinition[] = [categoriasRoute, insumosRoute];

/**
 * Top-level routes, checked in order; the first match renders. Identity routes
 * own their API bootstrap. `businessRoute` matches every path, so it must stay
 * last. To add a screen: create `routes/<unit>.tsx` (+ test) and register it here.
 */
export const ROUTES: RouteDefinition[] = [
  groupsRoute,
  inicioRoute,
  loginRoute,
  requiredPasswordRoute,
  accountRoute,
  passwordChangeRoute,
  passwordResetRoute,
  userImportRoute,
  usuariosRoute,
  bulkCredentialsRoute,
  encuestasSegmentacionRoute,
  encuestasResultadosRoute,
  encuestasListaRoute,
  encuestasFormularioRoute,
  dashboardRoute,
  dashboardTableroRoute,
  encuestasRevisionRoute,
  inspeccionesActasRoute,
  inspeccionesActaDetalleRoute,
  inspeccionesAsignacionesRoute,
  inspeccionesEscuelasRoute,
  inspeccionesImportacionRoute,
  inspeccionesTableroRoute,
  cdiReportesRoute,
  cdiObservacionesRoute,
  cdiFormularioCalidadRoute,
  cdiBajasRoute,
  cdiCentrosRoute,
  cdiCentroDetalleRoute,
  cdiCentroFormRoute,
  cdiNominaRoute,
  cdiNominaListaRoute,
  cdiDocumentacionRoute,
  cdiTrabajadorRoute,
  cdiTrabajadorFormRoute,
  cdiFormulariosListaRoute,
  cdiFormularioDetalleRoute,
  cdiFormularioFormRoute,
  cdiUsuariosGenerarRoute,
  cdiDestinatarioFormRoute,
  cdiIntervencionFormRoute,
  cdiNominaFormularioRoute,
  cdiNominaAsistenciaRoute,
  cdfCentrosRoute,
  cdfCentroFormRoute,
  withSituacionCalleShell(dispositivosRoute),
  withSituacionCalleShell(dispositivoFormRoute),
  withSituacionCalleShell(dispositivoEliminarRoute),
  cdfCentroUsuarioRoute,
  cdfBeneficiariosRoute,
  cdfActividadRoute,
  cdfActividadListRoute,
  cdfActividadFormRoute,
  cdfAsistenciaRoute,
  cdfParticipantesRoute,
  cdfInformeCabalRoute,
  cdfCargaMasivaRoute,
  withSituacionCalleShell(datacalleRelevamientosRoute),
  withSituacionCalleShell(datacalleCasosRoute),
  duplasRoute,
  duplasFormRoute,
  montosRoute,
  actividadesPnudRoute,
  pasRoute,
  pasCrucesRoute,
  pasInformesRoute,
  pasInformesGenerarRoute,
  pasTitularesImportarRoute,
  pasPersonaFormRoute,
  admisionesTemplatesRoute,
  admisionesTemplatesFormRoute,
  admisionesTemplatesVersionRoute,
  admisionesInformeDetalleRoute,
  admisionesInformeComplementarioRoute,
  admisionesInformeEditorRoute,
  admisionesSeguimientoRoute,
  admisionesLegalesRoute,
  acompanamientosRoute,
  comedoresRoute,
  comedorBajaRoute,
  comedorFichaRoute,
  comedorFormRoute,
  comedorConvenioRoute,
  comedorTarjetaRoute,
  comedorNominaRoute,
  comedorAsistenciaHistorialRoute,
  comedorCertificacionesRoute,
  comedorTransaccionesRoute,
  expedientesPagosRoute,
  importarExpedientesRoute,
  rendicionMensualRoute,
  rendicionMensualPorComedorRoute,
  rendicionMensualDetalleRoute,
  rendicionMensualFormRoute,
  rendicionMensualAuditoriaRoute,
  rendicionFinalRoute,
  comunicadosMailingRoute,
  comunicadosRoute,
  comedorIntervencionesRoute,
  comedorObservacionesRoute,
  comedorColaboradoresRoute,
  comedorActividadesRoute,
  comedorCursosRoute,
  comedorDuplaAsignarRoute,
  comedorNominaCrearRoute,
  comedorNominaBajaRoute,
  vatVouchersRoute,
  vatCatalogosRoute,
  vatCatalogosFormRoute,
  vatEvaluacionesRoute,
  vatEvaluacionesFormRoute,
  vatResultadosRoute,
  vatResultadosFormRoute,
  vatReporteRoute,
  vatVouchersFormRoute,
  vatParametriaDetalleRoute,
  vatAsistenciaRoute,
  vatInscripcionOfertaRoute,
  vatInscripcionOfertaFormRoute,
  vatContactosRoute,
  vatContactosFormRoute,
  vatUbicacionesRoute,
  vatUbicacionesFormRoute,
  vatIdentificadoresFormRoute,
  vatIdentificadoresRoute,
  vatModalidadInstitucionalRoute,
  vatModalidadInstitucionalFormRoute,
  vatCentrosUsuarioRoute,
  vatCentrosBajaRoute,
  vatCentrosListaRoute,
  vatCentrosDetalleRoute,
  vatCentrosFormularioRoute,
  vatInscripcionRoute,
  vatInscripcionFormRoute,
  vatBuscadorCiudadanoRoute,
  vatComisionDetalleRoute,
  vatComisionHorarioFormRoute,
  vatComisionFormRoute,
  vatComisionWizardRoute,
  vatOfertaRoute,
  vatCursoDetalleRoute,
  vatOfertaFormRoute,
  vatCursoFormRoute,
  vatPlanesFormRoute,
  vatPlanesRoute,
  vatComisionHorariosRoute,
  vatComisionListaRoute,
  ocrRoute,
  organizacionesRoute,
  organizacionConvenioRoute,
  organizacionDocumentosRoute,
  organizacionFirmantesRoute,
  organizacionRendicionesRoute,
  relevamientosRoute,
  relevamientosSeguimientosRoute,
  relevamientosActasRoute,
  relevamientosFormsRoute,
  ciudadano360Route,
  ciudadanoBajaRoute,
  ciudadanoColaRevisionRoute,
  ciudadanoListadoRoute,
  ciudadanoFamiliarEliminarRoute,
  ciudadanoFamiliarRoute,
  ciudadanoFormRoute,
  ciudadanoImportacionLoteRoute,
  ciudadanoImportacionRoute,
  ciudadanoHistorialRoute,
  auditoriaListadoRoute,
  auditoriaEventoRoute,
  coreNovedadesRoute,
  coreArquitecturaRoute,
  coreProgramasRoute,
  coreProgramaFormRoute,
  coreProgramaBajaRoute,
  corePapeleraRoute,
  corePapeleraRestaurarRoute,
  businessRoute(SHELL_ROUTES),
];

export function findRoute(pathname: string, routes: readonly RouteDefinition[] = ROUTES) {
  for (const route of routes) {
    const params = route.match(pathname);
    if (params !== null) return { route, params };
  }
  return null;
}
