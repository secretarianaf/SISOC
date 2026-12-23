import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Card, CardContent, Divider,
  LinearProgress, Stack, TextField, Typography,
} from "@mui/material";
import { ConfirmDialog, PageHeader, StateChip, useNotify } from "@sisoc/ui/ds";
import { cursosApi, mensajeDeError } from "@sisoc/api";
import type { AccionCurso, DetalleCurso } from "@sisoc/api";
import { CursoPreview, MomentoContenido, ResumenMomento } from "./CursoContenido";
import { ComparacionCurso } from "./ComparacionCurso";
import { EstadoChip } from "./CursosLista";
import { fechaCurso, pasos } from "./cursoConfig";

type Momento = DetalleCurso["momentos"][number];

function Progreso({ revisados, total, editable, hayComentarios, aprobar, pedir }: {
  revisados: number;
  total: number;
  editable: boolean;
  hayComentarios: boolean;
  aprobar: () => void;
  pedir: () => void;
}) {
  const porcentaje = total ? 100 * revisados / total : 0;
  return (
    <Card variant="outlined" sx={{ borderRadius: 4 }}>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h2" variant="h6">Tu revisión</Typography>
          <Typography variant="h4">{revisados} de {total}</Typography>
          <Typography variant="body2" color="text.secondary">Momentos revisados</Typography>
          <LinearProgress aria-label="Momentos revisados" value={porcentaje} variant="determinate"
            color={porcentaje === 100 ? "success" : porcentaje >= 50 ? "warning" : "error"} />
          <Typography variant="caption" color="text.secondary">
            Para aprobar, revisá todos los momentos y verificá que no queden comentarios abiertos.
          </Typography>
          <Divider />
          <Button variant="contained" disabled={!editable || revisados !== total || hayComentarios}
            onClick={aprobar}>Aprobar y publicar</Button>
          <Button variant="outlined" disabled={!editable || !hayComentarios} onClick={pedir}>Pedir cambios</Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

function RevisionMomento({ momento, curso, ocupado, expandido, alExpandir, guardar }: {
  momento: Momento;
  curso: DetalleCurso;
  ocupado: boolean;
  expandido: boolean;
  alExpandir: (expandir: boolean) => void;
  guardar: (accion: AccionCurso) => Promise<boolean>;
}) {
  const [comentario, setComentario] = useState("");
  const abierto = momento.comentario && !momento.resuelto;
  const anterior = curso.publicacion_anterior;
  const existia = momento.id === "video_integrador" ? Boolean(anterior?.video_integrador) : anterior?.modulos.some((m) => m.id === momento.id);
  const existe = momento.id === "video_integrador" ? Boolean(curso.borrador.video_integrador) : curso.borrador.modulos.some((m) => m.id === momento.id);
  const etiquetaCambio = !momento.modificado ? "Sin cambios"
    : momento.paso === 4 && anterior && !existia && existe ? "Nuevo"
    : momento.paso === 4 && anterior && existia && !existe ? "Eliminado" : "Modificado";
  return (
    <Accordion disableGutters elevation={0} variant="outlined" expanded={expandido}
      onChange={(_, expandir) => alExpandir(expandir)}
      sx={{ borderRadius: 2, "&::before": { display: "none" }, borderColor: abierto ? "error.main" : "divider",
        "&.Mui-expanded": { borderColor: abierto ? "error.main" : "primary.main" } }}>
      <AccordionSummary id={`revision-momento-${momento.id}`} aria-controls={`contenido-momento-${momento.id}`}
        expandIcon={<ExpandMoreIcon />}>
        <Stack direction="row" spacing={1.5} useFlexGap sx={{ flex: 1, alignItems: "center", pr: 1, flexWrap: "wrap", minWidth: 0 }}>
          <ResumenMomento datos={curso.borrador} momento={momento} />
          {momento.modificado != null && <StateChip label={etiquetaCambio} color={momento.modificado ? "info" : "neutral"} />}
          <StateChip label={abierto ? "Con comentario" : momento.revisado ? "Revisado" : "Sin revisar"}
            color={abierto ? "error" : momento.revisado ? "success" : "neutral"} />
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          {anterior && momento.modificado && <ComparacionCurso anterior={anterior} nuevo={curso.borrador} seccion={momento.id} />}
          <MomentoContenido datos={curso.borrador} momento={momento} />
          {momento.comentario && <Alert severity={momento.resuelto ? "success" : "error"}>{momento.comentario}</Alert>}
          {curso.estado === "pendiente" && (
            <Stack spacing={1.5} sx={{ bgcolor: "action.hover", borderRadius: 2, p: 2 }}>
              <Typography variant="subtitle2">Comentarios</Typography>
              <TextField label="Nuevo comentario" placeholder="Escribí qué hay que cambiar en este momento" multiline minRows={2} value={comentario}
                helperText="Indicá qué tiene que corregir quien armó el curso."
                onChange={(e) => setComentario(e.target.value)} slotProps={{ htmlInput: { maxLength: 5000 } }} />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "flex-end" }}>
                {abierto && <Button disabled={ocupado} onClick={() => {
                  void guardar({ accion: "revisar", momento: momento.id, revisado: false, comentario: "" })
                    .then((ok) => { if (ok) setComentario(""); });
                }}>Quitar comentario</Button>}
                <Button variant="outlined" disabled={ocupado || Boolean(comentario.trim())}
                  onClick={() => void guardar({ accion: "revisar", momento: momento.id, revisado: !momento.revisado })}>
                  {momento.revisado ? "Marcar como sin revisar" : "Marcar como revisado"}
                </Button>
                <Button variant="contained" disabled={ocupado || !comentario.trim() || comentario.trim() === momento.comentario}
                  onClick={() => void guardar({ accion: "revisar", momento: momento.id, comentario: comentario.trim() }).then((ok) => { if (ok) setComentario(""); })}>
                  Comentar
                </Button>
              </Stack>
            </Stack>
          )}
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}

export function CursoRevision({ inicial }: { inicial: DetalleCurso }) {
  const [curso, setCurso] = useState(inicial);
  const [expandido, expandir] = useState<string | null>(() =>
    inicial.momentos.find((momento) => momento.comentario && !momento.resuelto)?.id ?? null);
  const [preview, setPreview] = useState(false);
  const [decision, decidir] = useState<"aprobar" | "pedir_cambios" | null>(null);
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const client = useQueryClient();
  const notify = useNotify();
  const revisados = curso.momentos.filter((momento) => momento.revisado).length;
  const observados = curso.momentos.filter((momento) => momento.comentario && !momento.resuelto);
  const total = curso.momentos.length;
  const editable = curso.estado === "pendiente" && !ocupado;

  async function guardar(accion: AccionCurso) {
    setOcupado(true);
    setError("");
    try {
      const respuesta = await cursosApi.actuar(curso.id, curso.revision, accion);
      setCurso(respuesta);
      client.setQueryData(["curso", curso.id], respuesta);
      void client.invalidateQueries({ queryKey: ["cursos", "lista"] });
      if (accion.accion === "revisar" && accion.revisado && accion.momento) {
        const indice = respuesta.momentos.findIndex((momento) => momento.id === accion.momento);
        const siguiente = respuesta.momentos[indice + 1]?.id ?? null;
        expandir(siguiente);
        document.getElementById(`revision-momento-${siguiente ?? accion.momento}`)?.focus();
      }
      if (accion.accion === "aprobar" || accion.accion === "pedir_cambios") {
        const mensaje = accion.accion === "aprobar"
          ? `Aprobaste y publicaste ${respuesta.titulo}`
          : `Enviaste el pedido de cambios de ${respuesta.titulo}`;
        notify(mensaje, { severity: "success" });
        void navigate("/para-aprobar/");
      }
      return true;
    } catch (e) {
      setError(mensajeDeError(e));
      return false;
    } finally {
      setOcupado(false);
    }
  }
  if (preview) return <CursoPreview cerrar={() => setPreview(false)} curso={curso} revision />;
  return (
    <>
      <PageHeader title={curso.titulo || "Curso sin título"} backTo="/para-aprobar/"
        icon={<SchoolOutlinedIcon />}
        subtitle={<Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <EstadoChip estado={curso.estado_flujo ?? curso.estado} curso={curso} contextoRevision />
          <StateChip color="info" label="Curso PAS" dot={false} />
          {curso.enviado && `Enviado el ${fechaCurso(curso.enviado)}`}
        </Stack>}
        actions={<Button variant="outlined" startIcon={<VisibilityOutlinedIcon />}
          onClick={() => setPreview(true)}>Ver como estudiante</Button>}
      />
      {error && !decision && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {curso.tiene_publicacion && curso.estado_flujo !== "aprobado" && (
        <Alert severity="info" sx={{ mb: 2, "& .MuiAlert-message": { width: "100%", minWidth: 0 } }}>
          <Typography variant="subtitle2">Actualización de un curso publicado</Typography>
          <Box component="ul" sx={{ my: 0.5, pl: 2 }}>
            {curso.pasos.map((paso, indice) => paso.modificado && <li key={paso.id}>{pasos[indice].titulo} · {paso.detalle}</li>)}
          </Box>
          {curso.publicacion_anterior && curso.pasos.some((paso) => paso.id === "portada" && paso.modificado) &&
            <Accordion disableGutters elevation={0} sx={{ mt: 1 }}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>Ver portada modificada</AccordionSummary>
              <AccordionDetails><ComparacionCurso anterior={curso.publicacion_anterior} nuevo={curso.borrador} seccion="portada" /></AccordionDetails>
            </Accordion>}
          {curso.publicacion_anterior && curso.pasos.some((paso) => paso.id === "tipo" && paso.modificado) &&
            <Accordion disableGutters elevation={0} sx={{ mt: 1 }}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>Ver datos internos modificados</AccordionSummary>
              <AccordionDetails><ComparacionCurso anterior={curso.publicacion_anterior} nuevo={curso.borrador} seccion="tipo" /></AccordionDetails>
            </Accordion>}
        </Alert>
      )}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) 320px" }, gap: 3, alignItems: "start" }}>
        <Card variant="outlined" sx={{ borderRadius: 4 }}>
          <CardContent>
            <Stack spacing={1.5}>
              <Typography component="h2" variant="h6">Momentos del recorrido</Typography>
              <Typography variant="body2" color="text.secondary">Abrí cada momento, revisá el contenido y marcalo como revisado o dejá un comentario.</Typography>
              {curso.momentos.map((momento) => <RevisionMomento key={momento.id} momento={momento}
                curso={curso} ocupado={ocupado} guardar={guardar} expandido={expandido === momento.id}
                alExpandir={(abierto) => expandir(abierto ? momento.id : null)} />)}
            </Stack>
          </CardContent>
        </Card>
        <Stack spacing={2}>
          <Progreso revisados={revisados} total={total} editable={editable} hayComentarios={Boolean(observados.length)}
            aprobar={() => { setError(""); decidir("aprobar"); }} pedir={() => { setError(""); decidir("pedir_cambios"); }} />
          <Card variant="outlined" sx={{ borderRadius: 4 }}>
            <CardContent>
              <Typography component="h2" variant="h6">Nota de quien armó el curso</Typography>
              <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", my: 1 }}>{curso.borrador.nota_aprobacion || "Sin nota."}</Typography>
              <Typography variant="caption" color="text.secondary">{fechaCurso(curso.enviado)}</Typography>
            </CardContent>
          </Card>
          {curso.devolucion && <Alert severity="warning">{curso.devolucion}</Alert>}
        </Stack>
      </Box>
      <ConfirmDialog
        open={decision !== null} loading={ocupado}
        title={decision === "aprobar" ? "¿Aprobar y publicar el curso?" : "Pedir cambios"}
        body={decision === "aprobar"
          ? "El curso se publicará en el catálogo de Formando Capital Humano."
          : "Quien armó el curso va a recibir los comentarios y podrá reenviarlo cuando estén resueltos."}
        confirmLabel={decision === "aprobar" ? "Aprobar y publicar" : "Enviar pedido de cambios"}
        onClose={() => decidir(null)}
        onConfirm={() => {
          if (decision) void guardar({ accion: decision, comentario: nota });
        }}
      >
        <Stack spacing={2} sx={{ mt: 2 }}>
          {decision === "aprobar" ? <Alert severity="success">{revisados} de {total} momentos revisados. Sin comentarios abiertos.</Alert> : (
            <>
              <Alert severity="error">
                <Typography variant="subtitle2">Momentos con comentario</Typography>
                <Box component="ul" sx={{ m: 0, pl: 2 }}>
                  {observados.map((m) => <li key={m.id}>{m.titulo} · {m.comentario}</li>)}
                </Box>
              </Alert>
              <TextField label="Nota general (opcional)" multiline minRows={3} value={nota}
                onChange={(e) => setNota(e.target.value)} slotProps={{ htmlInput: { maxLength: 5000 } }} />
            </>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </ConfirmDialog>
    </>
  );
}
