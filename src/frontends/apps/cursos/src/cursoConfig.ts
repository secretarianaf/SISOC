import type { BorradorCurso } from "@sisoc/api";

const fecha = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires",
});

export function fechaCurso(valor: string | null) {
  return valor ? fecha.format(new Date(valor)) : "—";
}

export function tipoPregunta(pregunta: BorradorCurso["preguntas"][number]) {
  return pregunta.tipo ?? (pregunta.correctas.length > 1 ? "multiple" : "simple");
}

export function enlaceWeb(valor: string) {
  if (!valor) return undefined;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(valor) ? valor : `https://${valor}`);
    return ["https:", "http:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function nombreInterno(nombre: string) {
  return nombre.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, "-");
}

export const pasos = [
  { titulo: "Tipo de curso", ayuda: "Tipo y datos internos", descripcion: "Elegí el tipo de curso. Define qué campos vas a completar en los pasos siguientes y cómo se ve el curso para quien lo hace." },
  { titulo: "Portada", ayuda: "Título, bajada e imagen", descripcion: "Lo que se ve en el encabezado del curso y en las tarjetas del catálogo de Formando Capital Humano." },
  { titulo: "Inicio", ayuda: "Presentación, objetivos y mapa", descripcion: "Primer momento del recorrido. Se marca como completado cuando la persona entra al curso." },
  { titulo: "Módulos", ayuda: "Contenido del recorrido", descripcion: "Agregá los módulos que necesite el curso. No hay una cantidad fija: puede tener 3, 5 o los que hagan falta. Arrastrá para ordenarlos." },
  { titulo: "Evaluación", ayuda: "Preguntas y aprobación", descripcion: "Cargá las preguntas y marcá las respuestas correctas. No hace falta escribir código." },
  { titulo: "Cierre", ayuda: "Encuesta y constancia", descripcion: "Lo último del recorrido: la encuesta de opinión y la constancia de participación." },
  { titulo: "Revisión", ayuda: "Revisá y enviá", descripcion: "Revisá lo que falta antes de enviar el curso a aprobación." },
];
