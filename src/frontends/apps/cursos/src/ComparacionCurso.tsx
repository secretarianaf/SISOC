import { Box, Link, Paper, Stack, Typography } from "@mui/material";
import type { ArchivoCurso, BorradorCurso } from "@sisoc/api";
import { enlaceWeb, tipoPregunta } from "./cursoConfig";

type Valor = string | number | readonly string[] | ArchivoCurso | null | undefined;
type Cambio = { campo: string; anterior: Valor; nuevo: Valor };
type Pregunta = BorradorCurso["preguntas"][number] | BorradorCurso["encuesta_cierre"]["preguntas"][number];

const etiquetasTipo: Record<string, string> = {
  pas: "Curso PAS", pdf: "PDF", video: "Video", simple: "Selección simple", multiple: "Selección múltiple",
  abierta: "Abierta", escala: "Escala", si_no: "Sí / No", seleccion: "Selección simple", seleccion_multiple: "Selección múltiple",
  evaluacion: "Aprobar la evaluación", evaluacion_y_encuesta: "Aprobar la evaluación y completar la encuesta",
};

function valorTipo(tipo?: string) {
  return tipo ? etiquetasTipo[tipo] ?? tipo : undefined;
}

function cambiosPreguntas(antes: Pregunta[], despues: Pregunta[]): Cambio[] {
  const ids = [...new Set([...despues, ...antes].map((pregunta) => pregunta.id))];
  return ids.flatMap((id) => {
    const indiceAntes = antes.findIndex((p) => p.id === id);
    const indiceDespues = despues.findIndex((p) => p.id === id);
    const a = antes[indiceAntes];
    const d = despues[indiceDespues];
    const prefijo = `Pregunta ${indiceDespues >= 0 ? indiceDespues + 1 : indiceAntes + 1}${!a ? " · Nueva" : !d ? " · Eliminada" : ""}`;
    const correctas = (p?: Pregunta) => p && "correctas" in p ? p.correctas.map((n) => `${n}. ${p.opciones[n - 1] ?? ""}`) : undefined;
    const tipo = (p?: Pregunta) => p && valorTipo("correctas" in p ? tipoPregunta(p) : p.tipo);
    return [
      { campo: `${prefijo} · Orden`, anterior: indiceAntes < 0 ? null : indiceAntes + 1, nuevo: indiceDespues < 0 ? null : indiceDespues + 1 },
      { campo: `${prefijo} · Enunciado`, anterior: a?.enunciado, nuevo: d?.enunciado },
      { campo: `${prefijo} · Tipo`, anterior: tipo(a), nuevo: tipo(d) },
      { campo: `${prefijo} · Opciones`, anterior: a?.opciones, nuevo: d?.opciones },
      { campo: `${prefijo} · Respuestas correctas`, anterior: correctas(a), nuevo: correctas(d) },
    ];
  });
}

function camposComparables(a: BorradorCurso, d: BorradorCurso, seccion: string): Cambio[] {
  switch (seccion) {
    case "tipo": return [
      { campo: "Tipo de curso", anterior: valorTipo(a.tipo_curso), nuevo: valorTipo(d.tipo_curso) },
      { campo: "Categoría", anterior: a.categoria, nuevo: d.categoria },
      { campo: "Nombre interno", anterior: a.nombre_interno, nuevo: d.nombre_interno },
      { campo: "Prefijo de constancia", anterior: a.prefijo_constancia, nuevo: d.prefijo_constancia },
    ];
    case "portada": return [
      { campo: "Título", anterior: a.titulo, nuevo: d.titulo },
      { campo: "Bajada", anterior: a.descripcion, nuevo: d.descripcion },
      { campo: "Imagen de portada", anterior: a.imagen_portada, nuevo: d.imagen_portada },
      { campo: "Puntaje PAS", anterior: a.puntos, nuevo: d.puntos },
    ];
    case "inicio": return [
      { campo: "Presentación", anterior: a.presentacion, nuevo: d.presentacion },
      { campo: "Objetivos", anterior: a.objetivos, nuevo: d.objetivos },
      { campo: "Recorrido", anterior: a.recorrido, nuevo: d.recorrido },
      { campo: "Mapa del recorrido", anterior: a.mapa_recorrido_pdf, nuevo: d.mapa_recorrido_pdf },
    ];
    case "video_integrador": return [{ campo: "Video integrador", anterior: a.video_integrador, nuevo: d.video_integrador }];
    case "evaluacion": return [
      { campo: "Mínimo de aciertos", anterior: a.minimo_aciertos ?? `Automático (${Math.ceil(a.preguntas.length * 0.6)})`, nuevo: d.minimo_aciertos ?? `Automático (${Math.ceil(d.preguntas.length * 0.6)})` },
      ...cambiosPreguntas(a.preguntas, d.preguntas),
    ];
    case "encuesta": return [
      { campo: "Título de la encuesta", anterior: a.encuesta_cierre.titulo, nuevo: d.encuesta_cierre.titulo },
      { campo: "Bajada de la encuesta", anterior: a.encuesta_cierre.bajada, nuevo: d.encuesta_cierre.bajada },
      ...cambiosPreguntas(a.encuesta_cierre.preguntas, d.encuesta_cierre.preguntas),
    ];
    case "constancia": return [
      { campo: "Condición", anterior: valorTipo(a.constancia.condicion), nuevo: valorTipo(d.constancia.condicion) },
      { campo: "Texto de la constancia", anterior: a.constancia.texto, nuevo: d.constancia.texto },
    ];
    default: {
      const i = a.modulos.findIndex((m) => m.id === seccion);
      const j = d.modulos.findIndex((m) => m.id === seccion);
      const anterior = a.modulos[i];
      const nuevo = d.modulos[j];
      return [
        { campo: "Orden del módulo", anterior: i < 0 ? null : i + 1, nuevo: j < 0 ? null : j + 1 },
        { campo: "Título", anterior: anterior?.titulo, nuevo: nuevo?.titulo },
        { campo: "Subtítulo", anterior: anterior?.subtitulo, nuevo: nuevo?.subtitulo },
        { campo: "Descripción", anterior: anterior?.descripcion, nuevo: nuevo?.descripcion },
        { campo: "Tipo de recurso", anterior: valorTipo(anterior?.tipo), nuevo: valorTipo(nuevo?.tipo) },
        { campo: "Enlace", anterior: anterior?.url, nuevo: nuevo?.url },
        { campo: "Archivo", anterior: anterior?.archivo, nuevo: nuevo?.archivo },
      ];
    }
  }
}

function esArchivo(valor: Valor): valor is ArchivoCurso {
  return Boolean(valor && typeof valor === "object" && "id" in valor && "url" in valor);
}

function mostrarValor(valor: Valor, campo: string) {
  if (valor == null || valor === "" || (Array.isArray(valor) && !valor.length)) return <Typography variant="body2" color="text.secondary">Sin dato</Typography>;
  if (esArchivo(valor)) return <Stack spacing={1}>
    {campo === "Imagen de portada" && <Box component="img" src={valor.url} alt={valor.nombre} sx={{ maxWidth: "100%", maxHeight: 160, objectFit: "contain", alignSelf: "flex-start" }} />}
    <Link href={valor.url} target="_blank" rel="noreferrer" variant="body2" sx={{ overflowWrap: "anywhere" }}>{valor.nombre}</Link>
  </Stack>;
  if (Array.isArray(valor)) return <Box component="ol" sx={{ m: 0, pl: 3, typography: "body2", overflowWrap: "anywhere" }}>
    {valor.map((item, indice) => <li key={indice}>{item}</li>)}
  </Box>;
  if (typeof valor === "string" && (campo === "Enlace" || campo === "Video integrador")) {
    const href = enlaceWeb(valor);
    if (href) return <Link href={href} target="_blank" rel="noreferrer" variant="body2" sx={{ overflowWrap: "anywhere" }}>{valor}</Link>;
  }
  return <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{String(valor)}</Typography>;
}

function comparable(valor: Valor) {
  // Las rutas de descarga pueden variar; el identificador del archivo determina su versión.
  return esArchivo(valor) ? valor.id : valor == null || valor === "" ? null : valor;
}

export function ComparacionCurso({ anterior, nuevo, seccion }: { anterior: BorradorCurso; nuevo: BorradorCurso; seccion: string }) {
  const cambios = camposComparables(anterior, nuevo, seccion).filter(({ anterior, nuevo }) =>
    JSON.stringify(comparable(anterior)) !== JSON.stringify(comparable(nuevo)));
  if (!cambios.length) return null;
  return <Stack spacing={1.5}>
    <Typography variant="subtitle2" color="info.text">{cambios.length} {cambios.length === 1 ? "campo modificado" : "campos modificados"}</Typography>
    {cambios.map(({ campo, anterior, nuevo }) => <Paper key={campo} variant="outlined" sx={{ p: 2 }}>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>{campo}</Typography>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(0, 1fr) minmax(0, 1fr)" }, gap: 1.5 }}>
        <Box sx={{ p: 1.5, borderRadius: 1, bgcolor: "action.hover", minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>Publicado actualmente</Typography>
          {mostrarValor(anterior, campo)}
        </Box>
        <Box sx={{ p: 1.5, borderRadius: 1, border: 1, borderColor: "info.main", minWidth: 0 }}>
          <Typography variant="caption" color="info.text" component="div" sx={{ mb: 0.5 }}>Cambio propuesto</Typography>
          {mostrarValor(nuevo, campo)}
        </Box>
      </Box>
    </Paper>)}
  </Stack>;
}
