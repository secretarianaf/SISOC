import type { Legajo } from "@sisoc/api";
import type { Rol } from "../../dominio/permisos";

/** Presentation helpers shared by the expediente detail and the legajo panel. */

/** CUIL as 27-28441963-1; anything that is not 11 digits is shown as it came. */
export function formatearCuil(documento: string | null | undefined): string {
  const limpio = (documento ?? "").replace(/\D/g, "");
  if (limpio.length !== 11) return documento || "—";
  return `${limpio.slice(0, 2)}-${limpio.slice(2, 10)}-${limpio.slice(10)}`;
}

const ROLES: Record<string, string> = {
  beneficiario: "Beneficiaria",
  responsable: "Responsable",
  beneficiario_y_responsable: "Beneficiaria y responsable",
};

export const etiquetaRolLegajo = (rol: string | null | undefined): string => ROLES[rol ?? ""] ?? "—";

/** GDE number: EX-year-number-APN-agency#ministry (modulo-celiaquia.md, "Validaciones"). */
export const FORMATO_GDE = /^EX-\d{4}-\d+-APN-[A-Z0-9]+#[A-Z0-9]+$/;

export const MENSAJE_GDE =
  "Revisá el formato: EX-año-número-APN-repartición. Por ejemplo, EX-2026-108480391-APN-DDNAYF#MCH";

export const MAX_ARCHIVO_BYTES = 10 * 1024 * 1024;
export const FORMATOS_DOCUMENTO = ".pdf,.jpg,.jpeg,.png";

/** Observación column: Nación sees the answer waiting for review; Provincia the last published note. */
export function observacionDeLegajo(leg: Legajo, rol: Rol): string {
  const nacion = rol === "coordinacion" || rol === "tecnico";
  if (nacion && leg.revision_tecnico === "SUBSANADO") return "Respuesta de la provincia para revisar";
  return leg.subsanacion_motivo || "—";
}
