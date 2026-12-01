import type { RolSesion } from "@sisoc/api";
import type { EstadoExpediente } from "./estados";

/**
 * Who can do what, by role and expediente state (modulo-celiaquia.md, "Matriz
 * de permisos"). The screen draws only what the server accepts (D1); the server
 * still enforces it. Rows marked "a validar" in the doc follow what the design
 * draws today. Finalizado/Reabrir are out of scope (no backend yet).
 *
 * Every screen must ask these functions instead of comparing roles inline.
 *
 * `estado` arrives as the API string (boundary); the states listed inside each
 * rule are typed (`EstadoExpediente`), so a typo in a rule fails typecheck.
 *
 * Not drawn on purpose (they need backend support first): Finalizar/Reabrir an
 * expediente, reprocess the cross, and editing a legajo's personal data.
 */
export type Rol = RolSesion | null | undefined;

const es = (valor: string, ...valores: string[]) => valores.includes(valor);

/** Same as `es`, but the listed states are typed. */
const enEstado = (estado: string, ...estados: EstadoExpediente[]) => es(estado, ...estados);

export const puedeCrearExpediente = (rol: Rol) => rol === "provincia";

export const puedeEditarExpediente = (rol: Rol, estado: string) =>
  rol === "provincia" && enEstado(estado, "EN_ESPERA");

export const puedeConfirmarEnvio = (rol: Rol, estado: string) =>
  rol === "provincia" && enEstado(estado, "EN_ESPERA");

export const puedeEliminarExpediente = (rol: Rol) => rol === "coordinacion";

export const puedeRecepcionar = (rol: Rol, estado: string) =>
  rol === "coordinacion" && enEstado(estado, "CONFIRMACION_DE_ENVIO");

export const puedeAsignarTecnico = (rol: Rol, estado: string) =>
  rol === "coordinacion" && enEstado(estado, "RECEPCIONADO", "ASIGNADO");

export const puedeGestionarDocumentacion = (rol: Rol, estado: string) =>
  rol === "provincia" && enEstado(estado, "EN_ESPERA");

export const puedeCorregirRegistrosErroneos = (rol: Rol, estado: string) =>
  rol === "provincia" && enEstado(estado, "EN_ESPERA");

export const puedeEliminarLegajo = (rol: Rol, estado: string) =>
  (rol === "provincia" && enEstado(estado, "EN_ESPERA")) ||
  (rol === "coordinacion" &&
    enEstado(estado, "EN_ESPERA", "CONFIRMACION_DE_ENVIO", "RECEPCIONADO", "ASIGNADO"));

/** Coordinación and the technical team: the roles that work for Nación. */
export const esNacion = (rol: Rol) => rol === "coordinacion" || rol === "tecnico";

/** Approve, ask for a fix or reject: only from Pendiente or Subsanado. */
export const puedeDecidirLegajo = (rol: Rol, estado: string, revision: string | null | undefined) =>
  esNacion(rol) &&
  enEstado(estado, "ASIGNADO", "CRUCE_FINALIZADO") &&
  es(revision ?? "PENDIENTE", "PENDIENTE", "SUBSANADO");

export const puedeValidarRenaper = (rol: Rol, estado: string) =>
  esNacion(rol) && enEstado(estado, "ASIGNADO", "CRUCE_FINALIZADO");

export const puedeComentarTecnico = (rol: Rol, estado: string) =>
  esNacion(rol) && enEstado(estado, "ASIGNADO", "CRUCE_FINALIZADO");

export const puedeResponderSubsanacion = (rol: Rol, estado: string, revision: string | null | undefined) =>
  rol === "provincia" && enEstado(estado, "ASIGNADO") && revision === "SUBSANAR";

export const puedeCorregirEvaluacion = (rol: Rol, estado: string) =>
  rol === "coordinacion" && enEstado(estado, "ASIGNADO", "CRUCE_FINALIZADO");

/**
 * Only the assigned technical team runs the cross (api_views `cruce`: técnico
 * asignado or admin). The doc's N19 also lists Coordinación, but the server
 * rejects it, so it is not drawn (D1). Admin shows up as "coordinacion".
 */
export const puedeSubirCruce = (rol: Rol, estado: string) =>
  rol === "tecnico" && enEstado(estado, "ASIGNADO");

/** The server hands the Excel original only to Coordinación and admin (api_views `excel_masivo`). */
export const puedeDescargarExcelOriginal = (rol: Rol) => rol === "coordinacion";

export const puedeDescargarNominas = (rol: Rol, estado: string) =>
  esNacion(rol) && enEstado(estado, "ASIGNADO", "CRUCE_FINALIZADO");

export const puedeGestionarCupo = (rol: Rol) => rol === "coordinacion";

/** Bandeja title per role (modulo-celiaquia.md, "Roles"). */
export const tituloBandeja = (rol: Rol) =>
  rol === "provincia"
    ? "Mis expedientes"
    : rol === "tecnico"
      ? "Mis expedientes asignados"
      : "Bandeja de Subsecretaría";

export const etiquetaRol = (rol: Rol) =>
  rol === "provincia"
    ? "Provincia"
    : rol === "coordinacion"
      ? "Coordinación"
      : rol === "tecnico"
        ? "Equipo técnico"
        : "Sin rol en Celiaquía";

/**
 * Quick filter chips (Figma): only Coordinación has them; Provincia and Equipo
 * técnico filter through the bar alone.
 */
export const estadosConTarea = (rol: Rol): string[] =>
  rol === "coordinacion" ? ["CONFIRMACION_DE_ENVIO", "RECEPCIONADO", "ASIGNADO"] : [];
