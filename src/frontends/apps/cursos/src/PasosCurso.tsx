import { useState } from "react";
import type { ReactNode } from "react";
import AddIcon from "@mui/icons-material/Add";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Checkbox, FormControlLabel, FormGroup, IconButton, MenuItem, Paper, Radio, RadioGroup, Stack, TextField, Typography,
} from "@mui/material";
import { ProgramIcon, StateChip } from "@sisoc/ui/ds";
import type { BorradorCurso, DetalleCurso } from "@sisoc/api";
import { Archivo, ListaOrdenable, Subtitulo, Texto } from "./CamposCurso";
import { nombreInterno, pasos, tipoPregunta } from "./cursoConfig";

export type Cambiar = <K extends keyof BorradorCurso>(clave: K, valor: BorradorCurso[K]) => void;
type CamposProps = { datos: BorradorCurso; cambiar: Cambiar };
type AdjuntosProps = {
  cursoId: number;
  disabled: boolean;
  onLoading: (cargando: boolean) => void;
};
type Modulo = BorradorCurso["modulos"][number];
type Pregunta = BorradorCurso["preguntas"][number];
type Encuesta = BorradorCurso["encuesta_cierre"];
type PreguntaEncuesta = Encuesta["preguntas"][number];

const nuevaClave = () => ({ id: crypto.randomUUID() });
const nuevoModulo = (): Modulo => ({
  ...nuevaClave(), titulo: "", subtitulo: "", descripcion: "", tipo: "pdf", url: "", archivo: null,
});
const nuevaPregunta = (): Pregunta => ({
  ...nuevaClave(), tipo: "simple", enunciado: "", opciones: ["", "", "", ""], correctas: [],
});
const nuevaPreguntaEncuesta = (): PreguntaEncuesta => ({
  ...nuevaClave(), enunciado: "", tipo: "abierta", opciones: [],
});
const bloque = { p: 2, bgcolor: "action.hover", borderRadius: 2 };

function Tipo({ datos, cambiar }: CamposProps) {
  return (
    <Stack spacing={3}>
      <RadioGroup aria-label="Tipo de curso" value={datos.tipo_curso}>
        <FormControlLabel value="pas" control={<Radio />} sx={{
          m: 0, px: 1.5, py: 1, maxWidth: 360, border: 2, borderColor: "primary.main",
          bgcolor: "action.selected", borderRadius: 2, alignItems: "flex-start",
        }} label={
          <Stack spacing={1} sx={{ py: 1, alignItems: "flex-start" }}>
            <Typography variant="subtitle1Medium">Curso PAS</Typography>
            <Typography variant="body2" color="text.secondary">
              Suma puntos para quienes participan del Programa de Acompañamiento Social. El puntaje se define en cada curso.
            </Typography>
            <StateChip label="Suma: puntaje del curso" color="primary" dot={false} />
          </Stack>
        } />
      </RadioGroup>
      <Subtitulo titulo="Datos internos" ayuda="Ordenan el curso en la plataforma. Quien hace el curso solo ve la categoría." />
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
        <TextField label="Categoría" fullWidth value={datos.categoria} slotProps={{ input: { readOnly: true } }}
          helperText={`Se muestra arriba del título: CURSO · ${datos.categoria}`} />
        <Texto label="Nombre interno" required value={datos.nombre_interno}
          helperText="Solo lo ve el equipo. Se guarda con guiones en lugar de espacios y sin tildes."
          onChange={(e) => cambiar("nombre_interno", nombreInterno(e.target.value))} />
        <Texto label="Prefijo de constancia" required max={100} value={datos.prefijo_constancia}
          helperText="Se usa para numerar las constancias."
          onChange={(e) => cambiar("prefijo_constancia", e.target.value)} />
      </Box>
    </Stack>
  );
}

function Portada({ datos, cambiar, ...adjuntos }: CamposProps & AdjuntosProps) {
  return (
    <Stack spacing={2.5}>
      <Texto label="Título del curso" value={datos.titulo} required max={Math.max(70, datos.titulo.length)}
        helperText={`${datos.titulo.length} de 70 caracteres`}
        onChange={(e) => cambiar("titulo", e.target.value)} />
      <Texto label="Bajada" value={datos.descripcion} required multiline minRows={3} max={Math.max(160, datos.descripcion.length)}
        helperText={`${datos.descripcion.length} de 160 caracteres. Se muestra debajo del título.`}
        onChange={(e) => cambiar("descripcion", e.target.value)} />
      <Archivo {...adjuntos} clase="portada" label="Imagen de portada" value={datos.imagen_portada}
        helperText="1440 × 480 px. JPG o PNG, hasta 5 MB."
        onChange={(ref) => cambiar("imagen_portada", ref)} />
      {datos.tipo_curso === "pas" && (
        <Stack spacing={1.5} sx={bloque}>
          <Subtitulo titulo="Puntaje del curso" ayuda="Solo para cursos PAS. Cada curso puede otorgar un puntaje distinto." />
          <TextField label="Puntos que otorga el curso" type="number" required
            value={datos.puntos ?? ""} sx={{ maxWidth: 440 }}
            helperText={`Se muestra en el encabezado${datos.puntos === null ? "" : ` (+${datos.puntos} PUNTOS)`} y en el panel de progreso.`}
            slotProps={{ htmlInput: { min: 0, max: 2147483647, step: 1 } }}
            onChange={(e) => {
              const valor = Number(e.target.value);
              if (e.target.value === "") cambiar("puntos", null);
              else if (Number.isInteger(valor) && valor >= 0 && valor <= 2147483647) cambiar("puntos", valor);
            }} />
          <Typography variant="caption" color="text.secondary">El acumulado mensual de cada persona se ve en su perfil, no en el curso.</Typography>
        </Stack>
      )}
    </Stack>
  );
}

function Inicio({ datos, cambiar, ...adjuntos }: CamposProps & AdjuntosProps) {
  const [objetivos, setObjetivos] = useState(() => datos.objetivos.map((texto) => ({ ...nuevaClave(), texto })));
  return (
    <Stack spacing={2.5}>
      <Texto label="Presentación" required multiline minRows={4} max={30000}
        helperText="Se muestra al abrir el momento Inicio del recorrido."
        value={datos.presentacion} onChange={(e) => cambiar("presentacion", e.target.value)} />
      <Subtitulo titulo="Objetivos del curso" ayuda="Uno por campo. Se muestran en la caja Objetivos del curso. Arrastrá para cambiar el orden." />
      <ListaOrdenable filas={objetivos} nombre="objetivo" limite={100}
        onChange={(filas) => { setObjetivos(filas); cambiar("objetivos", filas.map((fila) => fila.texto)); }}
        agregar={() => ({ ...nuevaClave(), texto: "" })}
        etiqueta={(_, indice) => `Objetivo ${indice + 1}`}
        render={(fila, indice, actualizar) => <Texto size="small" label={`Objetivo ${indice + 1}`} max={2000}
          value={fila.texto} onChange={(e) => actualizar({ ...fila, texto: e.target.value })} />}
      />
      <Subtitulo titulo="Mapa del recorrido" ayuda="PDF con el cuadro del recorrido. Se abre desde el botón Abrir mapa del curso." />
      <Archivo {...adjuntos} clase="mapa" label="Mapa del recorrido (PDF)"
        value={datos.mapa_recorrido_pdf} onChange={(ref) => cambiar("mapa_recorrido_pdf", ref)} />
      {datos.recorrido.length > 0 && <Texto label="Mapa del recorrido en texto" multiline max={30000}
        value={datos.recorrido.join("\n")} onChange={(e) => cambiar("recorrido", e.target.value.split("\n"))} />}
    </Stack>
  );
}

function Modulos({
  datos, cambiar, momento, abrir, observados, observacion, ...adjuntos
}: CamposProps & AdjuntosProps & {
  momento: string | false;
  abrir: (clave: string | false) => void;
  observados?: string[];
  observacion?: (id: string) => ReactNode;
}) {
  const [video, mostrarVideo] = useState(Boolean(datos.video_integrador));
  return (
    <Stack spacing={2}>
      <Typography variant="body2">{datos.modulos.length + Number(video)} momentos en el recorrido</Typography>
      <ListaOrdenable filas={datos.modulos} nombre="módulo" limite={50} duplicar
        abierta={momento} setAbierta={abrir}
        observados={observados}
        observacion={(fila) => observacion?.(fila.id)}
        onChange={(filas) => cambiar("modulos", filas)} agregar={nuevoModulo}
        etiqueta={(_, i) => `Módulo ${i + 1}`}
        resumir={(fila, i) => (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
            <ProgramIcon>{fila.tipo === "pdf" ? <AttachFileIcon /> : <PlayArrowIcon />}</ProgramIcon>
            <Stack sx={{ minWidth: 0 }}>
              <Typography variant="subtitle2">Módulo {i + 1}{fila.titulo && ` · ${fila.titulo}`}</Typography>
              <Typography variant="caption" color="text.secondary">{fila.subtitulo || "Material de lectura o video"}</Typography>
            </Stack>
            <StateChip label={fila.tipo === "pdf" ? "PDF" : "Video"} dot={false} />
          </Stack>
        )}
        render={(fila, _, actualizar) => (
          <Stack spacing={2}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Texto label="Título del módulo" required value={fila.titulo} onChange={(e) => actualizar({ ...fila, titulo: e.target.value })} />
              <Texto label="Subtítulo" value={fila.subtitulo} helperText="Se ve debajo del título en el recorrido."
                onChange={(e) => actualizar({ ...fila, subtitulo: e.target.value })} />
            </Stack>
            <Texto label="Texto breve" multiline minRows={2} max={10000} value={fila.descripcion}
              helperText="Se muestra antes del PDF o del video."
              onChange={(e) => actualizar({ ...fila, descripcion: e.target.value })} />
            <Box>
              <Typography variant="body2" color="text.secondary">Tipo de recurso</Typography>
              <RadioGroup row aria-label="Tipo de recurso" value={fila.tipo}
                onChange={(_, value) => actualizar({ ...fila, tipo: value === "pdf" ? "pdf" : "video", archivo: null, url: "" })}>
                <FormControlLabel value="pdf" control={<Radio />} label="PDF" />
                <FormControlLabel value="video" control={<Radio />} label="Video" />
              </RadioGroup>
            </Box>
            {fila.tipo === "pdf" && <Archivo {...adjuntos} clase="modulo" label="Archivo PDF" value={fila.archivo}
              onChange={(ref) => actualizar({ ...fila, archivo: ref, url: ref ? "" : fila.url })} />}
            {!fila.archivo && <Texto label={fila.tipo === "video" ? "Enlace al video" : "Enlace a un PDF en línea"} max={500}
              value={fila.url} onChange={(e) => actualizar({ ...fila, url: e.target.value })} />}
          </Stack>
        )}
      />
      {video ? <Paper variant="outlined" sx={{ borderColor: observados?.includes("video_integrador") ? "error.main" : momento === "video_integrador" ? "primary.main" : "divider" }}>
        <Accordion disableGutters elevation={0} expanded={momento === "video_integrador"}
          onChange={(_, expandido) => abrir(expandido ? "video_integrador" : false)}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", flex: 1 }}>
              <ProgramIcon><PlayArrowIcon /></ProgramIcon>
              <Box sx={{ flex: 1 }}><Typography variant="subtitle2">Video integrador</Typography>
                <Typography variant="caption" color="text.secondary">Revisión de conceptos clave</Typography></Box>
              <StateChip label="Video integrador" dot={false} />
            </Stack>
          </AccordionSummary>
          <AccordionDetails>
            <Stack spacing={1}>
              <Texto label="Enlace al video integrador" max={500}
                helperText="Recurso opcional que sintetiza el recorrido."
                value={datos.video_integrador} onChange={(e) => cambiar("video_integrador", e.target.value)} />
              <Box><Button onClick={() => { mostrarVideo(false); cambiar("video_integrador", ""); abrir(false); }}>Quitar video integrador</Button></Box>
            </Stack>
          </AccordionDetails>
        </Accordion>
        {observados?.includes("video_integrador") && <Box sx={{ p: 2 }}>{observacion?.("video_integrador")}</Box>}
      </Paper> : <Box><Button startIcon={<AddIcon />} onClick={() => { mostrarVideo(true); abrir("video_integrador"); }}>Agregar video integrador</Button></Box>}
      <Alert severity="info">La evaluación, la encuesta y la constancia se agregan solas al final del recorrido. Las configurás en los pasos 5 y 6.</Alert>
    </Stack>
  );
}

function CamposPregunta({ fila, numero, actualizar }: {
  fila: Pregunta;
  numero: number;
  actualizar: (pregunta: Pregunta) => void;
}) {
  const tipo = tipoPregunta(fila);
  const multiple = tipo === "multiple";
  const grupo = `Respuestas correctas de la pregunta ${numero}`;
  const opciones = fila.opciones.map((opcion, indice) => {
    const valor = indice + 1;
    const correcta = fila.correctas.includes(valor);
    const letra = indice < 26 ? String.fromCharCode(65 + indice) : String(valor);
    const input = { "aria-label": `Marcar opción ${letra} como correcta` };
    return (
      <Stack key={indice} direction="row" sx={{ alignItems: "center", mb: 1 }}>
        {multiple
          ? <Checkbox checked={correcta} slotProps={{ input }} onChange={(_, marcado) => {
            const correctas = marcado
              ? [...fila.correctas, valor].sort((a, b) => a - b)
              : fila.correctas.filter((n) => n !== valor);
            actualizar({ ...fila, correctas });
          }} />
          : <Radio value={valor} slotProps={{ input }} />}
        <Texto label={`Opción ${letra}`} max={1000} size="small" value={opcion}
          onChange={(e) => actualizar({
            ...fila, opciones: fila.opciones.map((texto, j) => j === indice ? e.target.value : texto),
          })} />
        {correcta && <StateChip label="Correcta" color="success" dot={false} sx={{ ml: 1 }} />}
        {fila.opciones.length > 2 && (
          <IconButton size="small" aria-label={`Quitar opción ${letra}`}
            onClick={() => actualizar({
              ...fila,
              opciones: fila.opciones.filter((_, j) => j !== indice),
              correctas: fila.correctas.filter((n) => n !== valor).map((n) => n > valor ? n - 1 : n),
            })}>
            <DeleteOutlinedIcon fontSize="small" />
          </IconButton>
        )}
      </Stack>
    );
  });
  return (
    <Stack spacing={2}>
      <Texto label="Enunciado" max={500} value={fila.enunciado} required
        onChange={(e) => actualizar({ ...fila, enunciado: e.target.value })} />
      <Texto select label="Tipo de selección" value={tipo} sx={{ maxWidth: 360 }}
        helperText={multiple ? "Marcá una o más opciones correctas." : "Marcá una opción como correcta."}
        onChange={(e) => {
          const siguiente = e.target.value === "multiple" ? "multiple" : "simple";
          actualizar({ ...fila, tipo: siguiente, correctas: siguiente === "simple" ? fila.correctas.slice(0, 1) : fila.correctas });
        }}>
        <MenuItem value="simple">Selección simple</MenuItem>
        <MenuItem value="multiple">Selección múltiple</MenuItem>
      </Texto>
      <Subtitulo titulo={multiple ? "Opciones · marcá las correctas" : "Opciones · marcá la correcta"} />
      {multiple
        ? <FormGroup role="group" aria-label={grupo}>{opciones}</FormGroup>
        : <RadioGroup aria-label={grupo} value={fila.correctas[0] ?? ""}
          onChange={(_, value) => actualizar({ ...fila, correctas: [Number(value)] })}>{opciones}</RadioGroup>}
      <Box><Button startIcon={<AddIcon />} disabled={fila.opciones.length >= 50}
        onClick={() => actualizar({ ...fila, opciones: [...fila.opciones, ""] })}>Agregar opción</Button></Box>
    </Stack>
  );
}

function Evaluacion({ datos, cambiar }: CamposProps) {
  const cantidad = datos.preguntas.length;
  const minimo = datos.minimo_aciertos ?? Math.ceil(cantidad * 0.6);
  return (
    <Stack spacing={2}>
      <TextField label="Mínimo de respuestas correctas" type="number" value={datos.minimo_aciertos ?? ""}
        sx={{ maxWidth: 420 }} slotProps={{ htmlInput: { min: 1, max: 100, step: 1 } }}
        helperText={cantidad
          ? `En el curso se ve: ${cantidad} ${cantidad === 1 ? "pregunta" : "preguntas"} · mínimo ${minimo} ${minimo === 1 ? "correcta" : "correctas"}.${datos.minimo_aciertos === null ? " Se exige el 60 % de aciertos si dejás este campo vacío." : ""}`
          : "Agregá preguntas para definir el mínimo. Si dejás este campo vacío, se exige el 60 % de aciertos."}
        onChange={(e) => {
          const valor = Number(e.target.value);
          if (!e.target.value) cambiar("minimo_aciertos", null);
          else if (Number.isInteger(valor) && valor >= 1 && valor <= 100) cambiar("minimo_aciertos", valor);
        }} />
      <ListaOrdenable filas={datos.preguntas} nombre="pregunta" limite={100} duplicar
        observados={datos.preguntas.filter((p) => !p.correctas.length).map((p) => p.id)}
        onChange={(filas) => cambiar("preguntas", filas)} agregar={nuevaPregunta}
        etiqueta={(_, i) => `Pregunta ${i + 1}`}
        resumir={(fila, i) => <Stack direction="row" spacing={1} sx={{ alignItems: "center", flex: 1 }}><Box sx={{ flex: 1 }}><Typography variant="subtitle2">Pregunta {i + 1}{fila.enunciado && ` · ${fila.enunciado}`}</Typography>
          <Typography variant="caption" color="text.secondary">
            {fila.opciones.length} opciones{fila.correctas.length > 0 ? ` · ${tipoPregunta(fila) === "multiple" ? "correctas" : "correcta"}: ${fila.correctas.map((n) => String.fromCharCode(64 + n)).join(", ")}` : ""}
          </Typography></Box>{!fila.correctas.length && <StateChip label="Falta marcar la correcta" color="error" />}</Stack>}
        render={(fila, i, actualizar) => <CamposPregunta fila={fila} numero={i + 1} actualizar={actualizar} />}
      />
    </Stack>
  );
}

const tiposEncuesta = {
  abierta: "Respuesta abierta",
  escala: "Escala de 1 a 5",
  si_no: "Sí / No",
  seleccion: "Selección simple",
  seleccion_multiple: "Selección múltiple",
};

function Cierre({ datos, cambiar }: CamposProps) {
  const encuesta = datos.encuesta_cierre;
  const guardarEncuesta = (parcial: Partial<Encuesta>) => cambiar("encuesta_cierre", { ...encuesta, ...parcial });
  return (
    <Stack spacing={2.5}>
      <Subtitulo titulo="Encuesta de cierre" ayuda="Preguntas de opinión. No suman ni restan para aprobar." />
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <Texto label="Título" required value={encuesta.titulo} onChange={(e) => guardarEncuesta({ titulo: e.target.value })} />
        <Texto label="Subtítulo" max={2000} value={encuesta.bajada} onChange={(e) => guardarEncuesta({ bajada: e.target.value })} />
      </Stack>
      <ListaOrdenable filas={encuesta.preguntas} nombre="pregunta" limite={100} editar
        onChange={(preguntas) => guardarEncuesta({ preguntas })} agregar={nuevaPreguntaEncuesta}
        etiqueta={(_, i) => `Pregunta ${i + 1} de la encuesta`}
        resumir={(fila, i) => <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Typography variant="subtitle2">{fila.enunciado || `Pregunta ${i + 1}`}</Typography>
          <StateChip label={tiposEncuesta[fila.tipo]} dot={false} />
        </Stack>}
        render={(fila, _, actualizar) => <Stack spacing={2}>
          <Texto label="Pregunta de la encuesta" value={fila.enunciado} max={500}
            onChange={(e) => actualizar({ ...fila, enunciado: e.target.value })} />
          <Texto select label="Tipo de respuesta" value={fila.tipo}
            onChange={(e) => actualizar({ ...fila, tipo: e.target.value as PreguntaEncuesta["tipo"] })}>
            {Object.entries(tiposEncuesta).map(([value, label]) => <MenuItem value={value} key={value}>{label}</MenuItem>)}
          </Texto>
          {(fila.tipo === "seleccion" || fila.tipo === "seleccion_multiple") && <Texto label="Opciones (una por línea)" multiline minRows={3} max={25000}
            helperText={fila.tipo === "seleccion_multiple" ? "La persona puede elegir una o más opciones." : "La persona puede elegir una opción."}
            value={fila.opciones.join("\n")} onChange={(e) => actualizar({ ...fila, opciones: e.target.value.split("\n") })} />}
        </Stack>}
      />
      <Subtitulo titulo="Constancia de participación" ayuda="Se descarga desde el panel lateral y desde la tarjeta al final del recorrido." />
      <Texto select required label="Se habilita cuando la persona…" value={datos.constancia.condicion} sx={{ maxWidth: 480 }}
        helperText="Se muestra como ayuda en la tarjeta de constancia."
        onChange={(e) => cambiar("constancia", { ...datos.constancia, condicion: e.target.value as BorradorCurso["constancia"]["condicion"] })}>
        <MenuItem value="evaluacion">Aprueba la evaluación</MenuItem>
        <MenuItem value="evaluacion_y_encuesta">Aprueba la evaluación y completa la encuesta</MenuItem>
      </Texto>
      <Texto label="Texto de la constancia" required multiline max={5000} value={datos.constancia.texto}
        helperText="Los datos entre corchetes se completan solos."
        onChange={(e) => cambiar("constancia", { ...datos.constancia, texto: e.target.value })} />
      {datos.tipo_curso === "pas" && <Alert severity="info" title="Aviso de puntos PAS">
        <Typography variant="subtitle2">Aviso de puntos PAS</Typography>
        Al aprobar este curso se acreditan {datos.puntos ?? "los"} puntos en Formación PAS.
      </Alert>}
    </Stack>
  );
}

export function RevisionArmado({ datos, cambiar, resultados, irA }: CamposProps & {
  resultados: DetalleCurso["pasos"];
  irA: (paso: number) => void;
}) {
  const faltantes = resultados.filter((resultado) => !resultado.completo).length;
  return (
    <Stack spacing={2}>
      {faltantes > 0 && <Alert severity="warning">
        {faltantes === 1 ? "Falta 1 paso para poder enviar el curso." : `Faltan ${faltantes} pasos para poder enviar el curso.`}
        <Typography variant="body2">Corregí lo marcado para habilitar Enviar para aprobación.</Typography>
      </Alert>}
      <Box>
        {resultados.map((resultado, indice) => (
          <Stack direction={{ xs: "column", sm: "row" }} key={resultado.id} spacing={1}
            sx={{ p: 1.5, alignItems: { xs: "flex-start", sm: "center" }, borderBottom: 1, borderColor: "divider",
              bgcolor: resultado.completo ? undefined : "action.hover" }}>
            <Box sx={{ flex: 1 }}>
              <Typography variant="subtitle2">{pasos[indice].titulo}</Typography>
              <Typography variant="body2" color={resultado.completo ? "text.secondary" : "error.text"}>{resultado.detalle}</Typography>
            </Box>
            {resultado.modificado == null || !resultado.completo ? <StateChip label={resultado.completo ? "Completo" : "Falta un dato"} color={resultado.completo ? "success" : "error"} />
              : <StateChip label={resultado.modificado ? "Modificado" : "Sin cambios"} color={resultado.modificado ? "info" : "neutral"} />}
            <Button size="small" onClick={() => irA(indice)}>{resultado.completo ? "Editar" : "Corregir"}</Button>
          </Stack>
        ))}
      </Box>
      <Texto label="Nota para quien aprueba" multiline minRows={3} max={5000} value={datos.nota_aprobacion}
        helperText="Es interna: no la ve quien hace el curso."
        onChange={(e) => cambiar("nota_aprobacion", e.target.value)} />
    </Stack>
  );
}

export function CamposDePaso(props: CamposProps & AdjuntosProps & {
  paso: number;
  momento: string | false;
  abrir: (clave: string | false) => void;
  observados?: string[];
  observacion?: (id: string) => ReactNode;
}) {
  switch (props.paso) {
    case 0: return <Tipo {...props} />;
    case 1: return <Portada {...props} />;
    case 2: return <Inicio {...props} />;
    case 3: return <Modulos {...props} />;
    case 4: return <Evaluacion {...props} />;
    case 5: return <Cierre {...props} />;
    default: return null;
  }
}
