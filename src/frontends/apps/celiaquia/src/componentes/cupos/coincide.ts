const normalizar = (texto: string) => texto.toLowerCase().replace(/[#\-.\s]/g, "");

/** Filtro del lado del cliente: la consulta aparece en alguno de los textos (legajo, nombre, CUIL). */
export const coincide = (consulta: string, ...textos: (string | number | null | undefined)[]) => {
  const q = normalizar(consulta);
  return q === "" || textos.some((t) => normalizar(String(t ?? "")).includes(q));
};
