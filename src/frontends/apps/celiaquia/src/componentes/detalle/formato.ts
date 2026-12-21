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

/** "1 hijo a cargo" / "N hijos a cargo"; vacío si el legajo no tiene hijos. */
export const etiquetaHijosACargo = (cantidad: number | null | undefined): string => {
  const n = cantidad ?? 0;
  if (n <= 0) return "";
  return n === 1 ? "1 hijo a cargo" : `${n} hijos a cargo`;
};

type ConVinculo = { id: number; responsable_legajo_id?: number | null };

/**
 * Ordena para que cada responsable quede seguido de sus beneficiarios (como la
 * vista clásica). Respeta el orden original entre grupos; un beneficiario cuyo
 * responsable no está en la lista (filtrado u otra página) queda como raíz.
 */
export function ordenarPorFamilia<T extends ConVinculo>(legajos: T[]): T[] {
  const ids = new Set(legajos.map((l) => l.id));
  const hijosDe = new Map<number, T[]>();
  const raices: T[] = [];
  for (const l of legajos) {
    const padre = l.responsable_legajo_id;
    if (padre != null && padre !== l.id && ids.has(padre)) {
      hijosDe.set(padre, [...(hijosDe.get(padre) ?? []), l]);
    } else {
      raices.push(l);
    }
  }
  const salida: T[] = [];
  const vistos = new Set<number>();
  const agregar = (l: T) => {
    if (vistos.has(l.id)) return;
    vistos.add(l.id);
    salida.push(l);
    (hijosDe.get(l.id) ?? []).forEach(agregar);
  };
  raices.forEach(agregar);
  // Vínculos circulares (datos inconsistentes): no se pierde ninguna fila.
  legajos.forEach(agregar);
  return salida;
}

/** GDE number: EX-year-number-APN-agency#ministry (modulo-celiaquia.md, "Validaciones"). */
export const FORMATO_GDE = /^EX-\d{4}-\d+-APN-[A-Z0-9]+#[A-Z0-9]+$/;

export const MENSAJE_GDE =
  "Revisá el formato: EX-año-número-APN-repartición. Por ejemplo, EX-2026-108480391-APN-DDNAYF#MCH";

export const MAX_ARCHIVO_BYTES = 10 * 1024 * 1024;
export const FORMATOS_DOCUMENTO = ".pdf,.jpg,.jpeg,.png";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const faltantesDe = (leg: Legajo): string[] =>
  (leg.archivos ?? []).filter((a) => !a.cargado).map((a) => a.etiqueta);

/**
 * Observación column: Nación sees the answer waiting for review; Provincia the
 * last published note; a legajo with documents missing says which one.
 */
export function observacionDeLegajo(leg: Legajo, rol: Rol): string {
  const nacion = rol === "coordinacion" || rol === "tecnico";
  if (nacion && leg.revision_tecnico === "SUBSANADO") return "Respuesta de la provincia para revisar";
  if (leg.subsanacion_motivo) return leg.subsanacion_motivo;
  const faltan = faltantesDe(leg);
  if (faltan.length === 1) return `Falta ${faltan[0]}.`;
  if (faltan.length > 1) return `Faltan ${faltan.join(", ")}.`;
  return "—";
}

/** Archivos column: "N archivos" when complete, "x de y" while some are missing. */
export function archivosDeLegajo(leg: Legajo): string {
  const total = leg.archivos?.length ?? 0;
  if (total === 0) return "—";
  const cargados = leg.archivos.filter((a) => a.cargado).length;
  return cargados === total ? plural(total, "archivo", "archivos") : `${cargados} de ${total}`;
}

/**
 * "6 personas · 2 a subsanar · 3 subsanados": the summary under the Legajos
 * title and in Datos generales. Computed from the loaded legajos, no request.
 */
export function resumenLegajos(
  legajos: Legajo[],
  opciones: { estado?: string; registrosErroneos?: number; incompletos?: boolean } = {},
): string {
  const partes = [plural(legajos.length, "persona", "personas")];
  const cuenta = (revision: string) => legajos.filter((l) => l.revision_tecnico === revision).length;
  if (opciones.estado === "CRUCE_FINALIZADO") {
    partes.push(plural(cuenta("APROBADO"), "aprobado", "aprobados"));
    partes.push(plural(cuenta("RECHAZADO"), "rechazado", "rechazados"));
    return partes.join(" · ");
  }
  const incompletos = legajos.filter((l) => l.archivos_ok === false).length;
  if (opciones.incompletos && incompletos > 0) {
    partes.push(`${incompletos} con documentación incompleta`);
  } else {
    if (cuenta("SUBSANAR") > 0) partes.push(`${cuenta("SUBSANAR")} a subsanar`);
    if (cuenta("SUBSANADO") > 0) partes.push(plural(cuenta("SUBSANADO"), "subsanado", "subsanados"));
  }
  if (opciones.registrosErroneos) {
    partes.push(plural(opciones.registrosErroneos, "registro con errores", "registros con errores"));
  }
  return partes.join(" · ");
}
