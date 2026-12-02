/** Equipo técnico como en Figma: "Laura Méndez", "Diego Fernández y 1 más", "—". */
export function equipoTecnico(nombres: string[] | undefined): string {
  const lista = nombres ?? [];
  if (lista.length === 0) return "—";
  if (lista.length === 1) return lista[0];
  return `${lista[0]} y ${lista.length - 1} más`;
}

/** Línea de apoyo bajo el estado: "1 a subsanar · 3 subsanados"; nada si ambos son 0. */
export function resumenSubsanacion(aSubsanar: number | undefined, subsanados: number | undefined): string | null {
  const partes = [
    aSubsanar ? `${aSubsanar} a subsanar` : "",
    subsanados ? `${subsanados} ${subsanados === 1 ? "subsanado" : "subsanados"}` : "",
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(" · ") : null;
}
