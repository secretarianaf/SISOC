import type { StateChipColor } from "@sisoc/ui/ds";

/**
 * Labels and DS colors for every Celiaquía state (modulo-celiaquia.md, "Estados").
 *
 * Single source for every screen: a chip, a filter and a next-step notice must
 * never disagree on what a state is called or which color it has.
 */
export type EstadoVisual = { label: string; color: StateChipColor };

const sinDato = (valor: string): EstadoVisual => ({ label: valor || "—", color: "neutral" });

/** States of the circuit, in order. Internal states are not offered as filters (D3). */
export const ESTADOS_CIRCUITO = [
  "EN_ESPERA",
  "CONFIRMACION_DE_ENVIO",
  "RECEPCIONADO",
  "ASIGNADO",
  "CRUCE_FINALIZADO",
] as const;

export type EstadoExpediente = (typeof ESTADOS_CIRCUITO)[number];

const EXPEDIENTE: Record<string, EstadoVisual> = {
  EN_ESPERA: { label: "En espera", color: "warning" },
  CONFIRMACION_DE_ENVIO: { label: "Confirmación de envío", color: "info" },
  RECEPCIONADO: { label: "Recepcionado", color: "info" },
  ASIGNADO: { label: "Asignado", color: "info" },
  CRUCE_FINALIZADO: { label: "Cruce finalizado", color: "info" },
  // Internal states (not in the DS circuit) that old records may still carry:
  // shown as they are, never disguised as a circuit state.
  CREADO: { label: "Creado", color: "neutral" },
  PROCESADO: { label: "Procesado", color: "neutral" },
  PROCESO_DE_CRUCE: { label: "Proceso de cruce", color: "info" },
};

export const estadoExpediente = (estado: string): EstadoVisual =>
  EXPEDIENTE[estado] ?? sinDato(estado);

const REVISION: Record<string, EstadoVisual> = {
  PENDIENTE: { label: "Pendiente", color: "neutral" },
  SUBSANAR: { label: "A subsanar", color: "warning" },
  SUBSANADO: { label: "Subsanado", color: "info" },
  APROBADO: { label: "Aprobado", color: "success" },
  RECHAZADO: { label: "Rechazado", color: "error" },
};

/** Technical review of a legajo: the only state the legajo table shows (D4). */
export const estadoRevision = (revision: string | null | undefined): EstadoVisual =>
  REVISION[revision ?? "PENDIENTE"] ?? sinDato(revision ?? "");

/** `estado_validacion_renaper`: 0 not validated, 1 accepted, 2 rejected, 3 to fix. */
const RENAPER: Record<number, EstadoVisual> = {
  0: { label: "Sin validar", color: "neutral" },
  1: { label: "Aceptada", color: "success" },
  2: { label: "Rechazada", color: "error" },
  3: { label: "A subsanar", color: "warning" },
};

export const estadoIdentidad = (codigo: number | null | undefined): EstadoVisual =>
  RENAPER[codigo ?? 0] ?? RENAPER[0];

const SINTYS: Record<string, EstadoVisual> = {
  SIN_CRUCE: { label: "Sin cruce", color: "neutral" },
  MATCH: { label: "Coincide", color: "success" },
  NO_MATCH: { label: "No coincide", color: "error" },
};

export const estadoCruce = (resultado: string | null | undefined): EstadoVisual =>
  SINTYS[resultado ?? "SIN_CRUCE"] ?? sinDato(resultado ?? "");

const CUPO: Record<string, EstadoVisual> = {
  NO_EVAL: { label: "Sin evaluar", color: "neutral" },
  DENTRO: { label: "Dentro", color: "success" },
  FUERA: { label: "Lista de espera", color: "warning" },
};

export const estadoCupo = (estado: string | null | undefined): EstadoVisual =>
  CUPO[estado ?? "NO_EVAL"] ?? sinDato(estado ?? "");

export const estadoDocumentacion = (completa: boolean | null | undefined): EstadoVisual =>
  completa ? { label: "Completa", color: "success" } : { label: "Incompleta", color: "warning" };

const MOVIMIENTO: Record<string, EstadoVisual> = {
  ALTA: { label: "Alta", color: "success" },
  REACTIVACION: { label: "Reactivación", color: "success" },
  SUSPENDIDO: { label: "Suspensión", color: "warning" },
  FUERA: { label: "Lista de espera", color: "warning" },
  BAJA: { label: "Baja", color: "error" },
  AJUSTE: { label: "Ajuste", color: "neutral" },
};

export const estadoMovimiento = (tipo: string): EstadoVisual =>
  MOVIMIENTO[tipo] ?? sinDato(tipo);
