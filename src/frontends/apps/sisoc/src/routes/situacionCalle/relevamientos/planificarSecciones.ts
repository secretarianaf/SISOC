/**
 * Static field -> section table of "Planificar relevamiento" (I-2). It computes each section's
 * `errorCount` and maps server errors (400) to the section that holds the field.
 */
export type SeccionId = "identificacion" | "donde" | "cuando" | "equipo";

export const SECCIONES: { id: SeccionId; titulo: string; campos: readonly string[] }[] = [
  { id: "identificacion", titulo: "Identificación", campos: ["denominacion", "modalidad_papel", "observaciones"] },
  { id: "donde", titulo: "Dónde se releva", campos: ["provincia", "municipio", "localidades", "fase", "area_operativa", "dispositivo"] },
  { id: "cuando", titulo: "Cuándo", campos: ["fecha_inicio", "fecha_fin"] },
  { id: "equipo", titulo: "Equipo", campos: ["equipo"] },
];

/** Key used for the form-level (non field) errors. */
export const NON_FIELD = "__all__";

/** The section of a field; unknown fields and form-level errors fall back to Identificación. */
export function seccionDe(field: string): SeccionId {
  return SECCIONES.find((s) => s.campos.includes(field))?.id ?? "identificacion";
}

/** Fields with an error, per section. */
export function contarErrores(errors: Record<string, string>): Record<SeccionId, number> {
  const counts: Record<SeccionId, number> = { identificacion: 0, donde: 0, cuando: 0, equipo: 0 };
  for (const field of Object.keys(errors)) counts[seccionDe(field)] += 1;
  return counts;
}
