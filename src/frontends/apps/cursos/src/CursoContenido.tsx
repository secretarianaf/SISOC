import { useState } from "react";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import StarIcon from "@mui/icons-material/Star";
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Checkbox,
  FormControlLabel, FormGroup, Link, Paper, Radio, RadioGroup, Stack, TextField, Typography,
} from "@mui/material";
import { PageHeader, ProgramIcon, StateChip } from "@sisoc/ui/ds";
import type { ArchivoCurso, BorradorCurso, DetalleCurso } from "@sisoc/api";
import { enlaceWeb, tipoPregunta } from "./cursoConfig";
import { EstadoChip } from "./CursosLista";

function ArchivoEnlace({ archivo }: { archivo?: ArchivoCurso | null }) {
  if (!archivo?.url) return null;
  return <Box><Button component="a" href={archivo.url} target="_blank" rel="noreferrer"
    startIcon={<AttachFileIcon />}>{archivo.nombre}</Button></Box>;
}

function Recurso({ url, label }: { url: string; label: string }) {
  const destino = enlaceWeb(url);
  if (!destino) return null;
  return <Link href={destino} target="_blank" rel="noreferrer" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
    {label}<OpenInNewIcon fontSize="small" />
  </Link>;
}

export function PortadaCurso({ datos }: { datos: BorradorCurso }) {
  return (
    <Stack spacing={1.5}>
      {datos.imagen_portada?.url && <Box component="img" alt="" src={datos.imagen_portada.url}
        sx={{ width: "100%", maxHeight: 260, objectFit: "cover", borderRadius: 2 }} />}
      <Typography component="h2" variant="h5">{datos.titulo || "Curso sin título"}</Typography>
      <Typography sx={{ whiteSpace: "pre-wrap" }}>{datos.descripcion}</Typography>
      {datos.puntos !== null && <Typography color="primary.text" variant="body2">{datos.puntos} puntos PAS</Typography>}
    </Stack>
  );
}

export function ResumenMomento({ datos, momento }: { datos: BorradorCurso; momento: DetalleCurso["momentos"][number] }) {
  const indice = datos.modulos.findIndex((m) => m.id === momento.id);
  const modulo = datos.modulos[indice];
  const icono = modulo ? (modulo.tipo === "pdf" ? <AttachFileIcon /> : <PlayArrowIcon />)
    : momento.id === "inicio" ? <SchoolOutlinedIcon /> : momento.id === "evaluacion" ? <TaskAltIcon />
    : momento.id === "encuesta" ? <InfoOutlinedIcon /> : momento.id === "constancia" ? <StarIcon /> : <PlayArrowIcon />;
  const descripcion = modulo ? `${modulo.subtitulo || (modulo.tipo === "pdf" ? "Material de lectura" : "Video explicativo")}${modulo.tipo === "pdf" ? " · PDF" : ""}`
    : momento.id === "inicio" ? `Presentación, ${datos.objetivos.length} objetivos y mapa del curso`
    : momento.id === "evaluacion" ? `${datos.preguntas.length} preguntas · mínimo ${datos.minimo_aciertos ?? Math.ceil(datos.preguntas.length * 0.6)} correctas`
    : momento.id === "encuesta" ? `${datos.encuesta_cierre.preguntas.length} preguntas`
    : momento.id === "constancia" ? "Se habilita al completar y aprobar" : "Revisión de conceptos clave";
  return <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flex: 1 }}>
    <ProgramIcon>{icono}</ProgramIcon>
    <Box><Typography variant="subtitle1Medium">{modulo ? `Módulo ${indice + 1}: ` : ""}{momento.titulo}</Typography>
      <Typography variant="body2" color="text.secondary">{descripcion}</Typography></Box>
  </Stack>;
}

export function MomentoContenido({
  datos, momento, estudiante = false,
}: {
  datos: BorradorCurso;
  momento: DetalleCurso["momentos"][number];
  estudiante?: boolean;
}) {
  if (momento.id === "inicio") return (
    <Stack spacing={1.5}>
      <Typography sx={{ whiteSpace: "pre-wrap" }}>{datos.presentacion}</Typography>
      {datos.objetivos.some(Boolean) && <Box><Typography variant="subtitle2">Objetivos</Typography>
        <Box component="ul" sx={{ mt: 0.5 }}>{datos.objetivos.filter(Boolean).map((objetivo, i) => <li key={i}>{objetivo}</li>)}</Box>
      </Box>}
      <ArchivoEnlace archivo={datos.mapa_recorrido_pdf} />
      {datos.recorrido.length > 0 && <Box component="ol">{datos.recorrido.map((texto, i) => <li key={i}>{texto}</li>)}</Box>}
    </Stack>
  );
  if (momento.id === "video_integrador") return datos.video_integrador
    ? <Recurso url={datos.video_integrador} label="Abrir video integrador" />
    : <Typography color="text.secondary">Este video se quitó de la versión nueva.</Typography>;
  if (momento.id === "evaluacion") return (
    <Stack spacing={2}>
      <Typography variant="body2">Mínimo de aciertos: {datos.minimo_aciertos ?? Math.ceil(datos.preguntas.length * 0.6)}</Typography>
      {datos.preguntas.map((pregunta) => (
        <Box key={pregunta.id}>
          <Typography variant="subtitle2">{pregunta.enunciado}</Typography>
          {estudiante && tipoPregunta(pregunta) === "multiple" ? (
            <FormGroup aria-label={pregunta.enunciado}>
              {pregunta.opciones.map((texto, i) => <FormControlLabel key={i} control={<Checkbox />} label={texto} />)}
            </FormGroup>
          ) : estudiante ? (
            <RadioGroup aria-label={pregunta.enunciado}>
              {pregunta.opciones.map((texto, i) => <FormControlLabel key={i} value={i} control={<Radio />} label={texto} />)}
            </RadioGroup>
          ) : (
            <Box component="ol" sx={{ mt: 0.5 }}>{pregunta.opciones.map((opcion, i) => (
              <li key={i}>{opcion}{pregunta.correctas.includes(i + 1) && " · Correcta"}</li>
            ))}</Box>
          )}
        </Box>
      ))}
    </Stack>
  );
  if (momento.id === "encuesta") {
    const encuesta = datos.encuesta_cierre;
    return <Stack spacing={2}>
      <Typography variant="subtitle2">{encuesta.titulo}</Typography>
      <Typography>{encuesta.bajada}</Typography>
      {encuesta.preguntas.map((pregunta) => {
        const multiple = pregunta.tipo === "seleccion_multiple";
        if (pregunta.tipo === "abierta") return estudiante
          ? <TextField key={pregunta.id} label={pregunta.enunciado} multiline fullWidth />
          : <Typography key={pregunta.id}>{pregunta.enunciado}</Typography>;
        const opciones = pregunta.tipo === "escala" ? ["1", "2", "3", "4", "5"]
          : pregunta.tipo === "si_no" ? ["Sí", "No"] : pregunta.opciones;
        return (
          <Box key={pregunta.id}>
            <Typography>{pregunta.enunciado}</Typography>
            {!estudiante ? (
              <Box component="ul" sx={{ mt: 0.5 }}>
                {opciones.map((texto, i) => <li key={i}>{texto}</li>)}
              </Box>
            ) : multiple ? (
              <FormGroup role="group" aria-label={pregunta.enunciado}>
                {opciones.map((texto, i) => <FormControlLabel key={i} control={<Checkbox />} label={texto} />)}
              </FormGroup>
            ) : (
              <RadioGroup row={pregunta.tipo !== "seleccion"} aria-label={pregunta.enunciado}>
                {opciones.map((texto, i) => <FormControlLabel key={i} value={i} control={<Radio />} label={texto} />)}
              </RadioGroup>
            )}
          </Box>
        );
      })}
    </Stack>;
  }
  if (momento.id === "constancia") return <Stack spacing={1}>
    <Typography sx={{ whiteSpace: "pre-wrap" }}>{datos.constancia.texto}</Typography>
    <Typography variant="body2" color="text.secondary">
      Disponible al aprobar la evaluación{datos.constancia.condicion === "evaluacion_y_encuesta" ? " y completar la encuesta" : ""}.
    </Typography>
    {datos.puntos !== null && <Alert severity="info">Al aprobar se acreditan {datos.puntos} puntos en Formación PAS.</Alert>}
  </Stack>;
  const modulo = datos.modulos.find((fila) => fila.id === momento.id);
  if (!modulo) return <Typography color="text.secondary">Este módulo se quitó del borrador.</Typography>;
  return <Stack spacing={1.5}>
    {modulo.subtitulo && <Typography variant="subtitle2">{modulo.subtitulo}</Typography>}
    <Typography sx={{ whiteSpace: "pre-wrap" }}>{modulo.descripcion}</Typography>
    <ArchivoEnlace archivo={modulo.archivo} />
    <Recurso url={modulo.url} label={modulo.tipo === "video" ? "Abrir video" : "Abrir PDF"} />
  </Stack>;
}

export function CursoPreview({
  cerrar, curso, revision = false,
}: { cerrar: () => void; curso: DetalleCurso; revision?: boolean }) {
  const [expandido, expandir] = useState<string | false>(false);
  const datos = curso.borrador;
  const versionNueva = curso.tiene_publicacion && curso.estado_flujo !== "aprobado";
  return (
    <>
      <PageHeader title={datos.titulo || "Curso sin título"} icon={<SchoolOutlinedIcon />}
        onBack={cerrar} backLabel={revision ? "Volver a revisar" : "Volver a editar"}
        subtitle={<Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <EstadoChip estado={curso.estado_flujo} curso={curso} />
          <StateChip color="info" label="Curso PAS" dot={false} />
          {versionNueva && <Typography variant="caption">Versión nueva</Typography>}
        </Stack>} />
      <Stack spacing={3}>
        <Alert severity="info">
          <Typography variant="subtitle1Medium">{versionNueva ? "Vista previa de la versión nueva" : "Vista previa del curso"}</Typography>
          Muestra los momentos en el orden en que los recorre quien hace el curso. {versionNueva && "La versión publicada no cambia hasta que se apruebe esta. "}El diseño final es el de la plataforma de FCH.
        </Alert>
        <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 }, borderRadius: 4 }}>
          <Typography variant="h6" component="h2">Momentos del recorrido</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Así se ordena el curso para quien lo hace. Abrí cada momento para ver su contenido.</Typography>
          <Stack spacing={2}>
            {curso.momentos.filter((m) => m.paso !== 4 || (m.id === "video_integrador" ? Boolean(datos.video_integrador) : datos.modulos.some((modulo) => modulo.id === m.id))).map((momento) => {
              return <Accordion key={momento.id} disableGutters elevation={0} variant="outlined"
                expanded={expandido === momento.id} onChange={(_, abierto) => expandir(abierto ? momento.id : false)}
                sx={{ borderRadius: 2, "&::before": { display: "none" }, "&.Mui-expanded": { borderColor: "primary.main" } }}>
                <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ py: 0.5 }}>
                  <ResumenMomento datos={datos} momento={momento} />
                </AccordionSummary>
                <AccordionDetails sx={{ pl: { xs: 2, sm: 8.5 }, pb: 2 }}><MomentoContenido datos={datos} momento={momento} estudiante /></AccordionDetails>
              </Accordion>;
            })}
          </Stack>
        </Paper>
      </Stack>
    </>
  );
}
