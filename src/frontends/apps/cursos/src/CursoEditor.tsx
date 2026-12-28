import { useCallback, useEffect, useRef, useState } from "react";
import { useBlocker, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";
import ErrorOutlinedIcon from "@mui/icons-material/ErrorOutlined";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import {
  Alert, Box, Button, Divider, Paper, Stack, Step, StepButton, Stepper, Typography,
} from "@mui/material";
import { ConfirmDialog, PageHeader, StateChip, useNotify } from "@sisoc/ui/ds";
import { cursosApi, mensajeDeError } from "@sisoc/api";
import type { AccesoCursos, AccionCurso, BorradorCurso, DetalleCurso } from "@sisoc/api";
import { CursoPreview, MomentoContenido, PortadaCurso } from "./CursoContenido";
import { EstadoChip } from "./CursosLista";
import { CamposDePaso, RevisionArmado } from "./PasosCurso";
import { pasos } from "./cursoConfig";
import { HistorialCurso } from "./HistorialCurso";

const pasoRevision = pasos.length - 1;
const formatoLista = new Intl.ListFormat("es-AR");

function useAutoguardado(inicial: DetalleCurso) {
  const [detalle, mostrarDetalle] = useState(inicial);
  const [datos, mostrarDatos] = useState(inicial.borrador);
  const [guardando, mostrarGuardando] = useState(false);
  const [error, mostrarError] = useState("");
  const confirmado = useRef(inicial);
  const actual = useRef(inicial.borrador);
  const ultimoGuardado = useRef(inicial.borrador);
  const enCurso = useRef<Promise<DetalleCurso> | null>(null);
  const client = useQueryClient();

  const recibir = useCallback((curso: DetalleCurso) => {
    confirmado.current = curso;
    mostrarDetalle(curso);
    client.setQueryData(["curso", curso.id], curso);
    void client.invalidateQueries({ queryKey: ["cursos", "lista"] });
  }, [client]);

  function cambiar<K extends keyof BorradorCurso>(clave: K, valor: BorradorCurso[K]) {
    actual.current = { ...actual.current, [clave]: valor };
    mostrarDatos(actual.current);
  }

  const guardar = useCallback(() => {
    if (enCurso.current) return enCurso.current;
    if (actual.current === ultimoGuardado.current) return Promise.resolve(confirmado.current);
    mostrarGuardando(true);
    mostrarError("");
    const envio = async () => {
      while (actual.current !== ultimoGuardado.current) {
        const borrador = actual.current;
        const respuesta = await cursosApi.guardar(inicial.id, confirmado.current.revision, borrador);
        ultimoGuardado.current = borrador;
        recibir(respuesta);
      }
      return confirmado.current;
    };
    enCurso.current = envio().catch((e: unknown) => {
      mostrarError(mensajeDeError(e));
      throw e;
    }).finally(() => {
      enCurso.current = null;
      mostrarGuardando(false);
    });
    return enCurso.current;
  }, [inicial.id, recibir]);

  useEffect(() => {
    const espera = window.setTimeout(() => { void guardar().catch(() => undefined); }, 650);
    return () => window.clearTimeout(espera);
  }, [datos, guardar]);

  const hayCambios = useCallback(() => actual.current !== ultimoGuardado.current, []);

  return { detalle, datos, cambiar, guardar, recibir, guardando, error, hayCambios };
}

export function CursoEditor({ inicial, acceso }: { inicial: DetalleCurso; acceso: AccesoCursos }) {
  const [url] = useSearchParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const { detalle, datos, cambiar, guardar, recibir, guardando, error, hayCambios } = useAutoguardado(inicial);
  const [paso, setPaso] = useState(() => {
    if (inicial.estado !== "con_cambios" && inicial.estado !== "desactivado") return 0;
    const pendientes = inicial.momentos.filter((m) => m.comentario && !m.resuelto).map((m) => m.paso - 1);
    return pendientes.length ? Math.min(...pendientes) : 0;
  });
  const [pasosRecorridos, setPasosRecorridos] = useState<number[]>([]);
  const [momento, abrirMomento] = useState<string | false>(false);
  const [preview, setPreview] = useState(false);
  const [descartar, setDescartar] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [accionEnCurso, setAccionEnCurso] = useState(false);
  const [errorAccion, setErrorAccion] = useState("");
  const [mostrarBloqueo, setMostrarBloqueo] = useState(false);
  const [salidaFallida, setSalidaFallida] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const soloLectura = url.get("vista") === "1" || !acceso.editar || detalle.estado === "pendiente";
  const ocupado = subiendo || accionEnCurso;
  const bloqueo = useBlocker(() => subiendo || hayCambios());
  const comentarios = detalle.estado === "con_cambios" || detalle.estado === "desactivado"
    ? detalle.momentos.filter((m) => m.comentario && !m.resuelto) : [];
  const corrigiendo = detalle.estado === "con_cambios" || (detalle.estado === "desactivado" && comentarios.length > 0);
  const pasosObservados = [...new Set(comentarios.map((m) => m.paso))];

  useEffect(() => {
    const reloj = window.setInterval(() => setAhora(Date.now()), 60_000);
    return () => window.clearInterval(reloj);
  }, []);

  useEffect(() => {
    if (bloqueo.state !== "blocked" || subiendo) return;
    let vigente = true;
    void guardar().then(
      () => { if (vigente) bloqueo.proceed(); },
      () => { if (vigente) setSalidaFallida(true); },
    );
    return () => { vigente = false; };
  }, [bloqueo, guardar, subiendo]);

  useEffect(() => {
    const advertir = (e: BeforeUnloadEvent) => {
      if (subiendo || hayCambios()) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", advertir);
    return () => window.removeEventListener("beforeunload", advertir);
  }, [hayCambios, subiendo]);

  function irA(indice: number, momentoId?: string) {
    if (indice === pasoRevision && comentarios.length > 0) {
      setMostrarBloqueo(true);
      window.scrollTo({ top: 0 });
      return;
    }
    if (indice !== paso) {
      setPasosRecorridos((anteriores) => anteriores.includes(paso) ? anteriores : [...anteriores, paso]);
      abrirMomento(momentoId ?? false);
    } else if (momentoId) {
      abrirMomento(momentoId);
      return;
    }
    setMostrarBloqueo(false);
    setPaso(indice);
    window.scrollTo({ top: 0 });
  }

  async function previsualizar() {
    try {
      await guardar();
      setPreview(true);
    } catch { /* El autoguardado informa el error y permite reintentar. */ }
  }

  async function actuar(accion: AccionCurso) {
    setAccionEnCurso(true);
    setErrorAccion("");
    try {
      const version = await guardar();
      const respuesta = await cursosApi.actuar(inicial.id, version.revision, accion);
      recibir(respuesta);
      if (accion.accion === "enviar") {
        notify(respuesta.tiene_publicacion
          ? `Enviaste los cambios de ${respuesta.titulo} a aprobación. La versión publicada se conserva.`
          : `Enviaste ${respuesta.titulo} a aprobación`, { severity: "success" });
        void navigate("/");
      }
      if (accion.accion === "descartar") {
        notify("Descartaste los cambios de la versión nueva", { severity: "success" });
        setDescartar(false);
        void navigate("/");
      }
    } catch (e) {
      setErrorAccion(mensajeDeError(e));
    } finally {
      setAccionEnCurso(false);
    }
  }

  const titulo = datos.titulo || datos.nombre_interno || "Nuevo curso";
  const minutos = Math.max(0, Math.floor((ahora - new Date(detalle.actualizado).getTime()) / 60_000));
  const guardado = minutos ? `Guardado automáticamente hace ${minutos} min` : "Guardado automáticamente recién";
  const completo = detalle.pasos.every((s) => s.completo);
  const progreso = guardando || hayCambios() ? "Guardando…" : guardado;
  const descripcionPaso = pasos[paso];
  const versionNueva = detalle.tiene_publicacion && detalle.estado_flujo !== "aprobado";
  const editandoPublicado = detalle.tiene_publicacion && !soloLectura;
  const comentarioModulo = (id: string) => {
    const comentario = comentarios.find((m) => m.id === id);
    if (!comentario) return null;
    return <Stack spacing={1} sx={{ p: 2, bgcolor: "action.hover", borderRadius: 2 }}>
      <Typography variant="caption" color="text.secondary">Equipo de aprobación</Typography>
      <Typography variant="body2">{comentario.comentario}</Typography>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
        <Button variant="outlined" size="small" onClick={() => abrirMomento(id)}>Editar módulo</Button>
        <Button variant="outlined" size="small" disabled={ocupado} onClick={() => void actuar({ accion: "resolver", momento: id })}>Marcar como resuelto</Button>
      </Stack>
    </Stack>;
  };
  if (preview) return <CursoPreview cerrar={() => setPreview(false)} curso={detalle} />;
  return (
    <>
      <PageHeader
        title={titulo}
        backTo="/"
        icon={<SchoolOutlinedIcon />}
        titleVariant="h4"
        subtitle={
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center" }}>
            <EstadoChip estado={detalle.estado_flujo ?? detalle.estado} curso={detalle} />
            <StateChip color="info" label="Curso PAS" dot={false} />
            {!soloLectura && <Box component="span" role="status">{error ? "Cambios sin guardar" : `${editandoPublicado ? "Versión nueva · " : ""}${progreso}`}</Box>}
          </Stack>
        }
        actions={<Stack direction="row" spacing={1}>
          {soloLectura && acceso.editar && versionNueva &&
            <Button color="error" disabled={ocupado} onClick={() => setDescartar(true)}>Descartar cambios</Button>}
          <Button startIcon={<VisibilityOutlinedIcon />} variant="outlined" disabled={ocupado}
            onClick={() => void previsualizar()}>Previsualizar</Button>
        </Stack>}
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}
        action={<Button color="inherit" size="small" onClick={() => void guardar().catch(() => undefined)}>Reintentar</Button>}>{error}</Alert>}
      {errorAccion && <Alert severity="error" sx={{ mb: 2 }}>{errorAccion}</Alert>}
      {soloLectura ? (
        <Stack spacing={2}>
          {detalle.estado === "pendiente" && <Alert severity="info">En revisión por el equipo de aprobación.</Alert>}
          <Paper variant="outlined" sx={{ p: 3 }}><PortadaCurso datos={datos} /></Paper>
          {detalle.momentos.map((m) => (
            <Paper key={m.id} variant="outlined" sx={{ p: 2 }}>
              <Typography component="h2" variant="h6" gutterBottom>{m.titulo}</Typography>
              <MomentoContenido datos={datos} momento={m} />
            </Paper>
          ))}
          <HistorialCurso cursoId={detalle.id} />
        </Stack>
      ) : (
        <Stack spacing={2}>
          <Paper variant="outlined" sx={{ p: 2, overflowX: "auto", borderRadius: 4 }}>
            <Stepper activeStep={paso} alternativeLabel nonLinear sx={{ minWidth: 680,
              "& .MuiStepIcon-root.Mui-active": { color: "warning.main" },
              "& .MuiStepIcon-root.Mui-completed": { color: "success.main" },
              "& .MuiStepConnector-root.Mui-completed .MuiStepConnector-line": { borderColor: "success.main" },
              "& .MuiStepConnector-root.Mui-active .MuiStepConnector-line": { borderColor: "success.main" },
            }}>
              {pasos.map(({ titulo: etiqueta, ayuda }, indice) => {
                const observado = pasosObservados.includes(indice + 1);
                return (
                  <Step key={etiqueta} completed={!observado && (corrigiendo || (indice !== paso && pasosRecorridos.includes(indice) && Boolean(detalle.pasos[indice]?.completo)))}>
                    <StepButton onClick={() => irA(indice)} disabled={ocupado} aria-current={paso === indice ? "step" : undefined}
                      icon={observado ? <Box sx={{ bgcolor: "error.main", color: "error.contrastText", borderRadius: "50%", width: 24, height: 24, display: "grid", placeItems: "center" }}><ErrorOutlinedIcon sx={{ fontSize: 16 }} /></Box> : undefined}
                      optional={<Typography variant="caption" color={observado ? "error.text" : "text.secondary"}>
                        {observado ? "Cambios pedidos" : ayuda}
                      </Typography>}>
                      {etiqueta}
                    </StepButton>
                  </Step>
                );
              })}
            </Stepper>
          </Paper>
          {mostrarBloqueo && pasosObservados.length > 0 && (
            <Alert severity="error">
              Hay correcciones pendientes en {formatoLista.format(pasosObservados.map((n) => pasos[n - 1].titulo))}.
              Resolvé los comentarios para continuar a Revisión.
            </Alert>
          )}
          <Paper variant="outlined" sx={{ borderRadius: 4, overflow: "hidden" }}>
            <Stack spacing={2.5} sx={{ p: { xs: 2, md: 3 } }}>
              {corrigiendo && <Alert severity="warning">
                <Typography variant="subtitle2">{comentarios.length > 0
                  ? `Quien aprueba pidió cambios en ${comentarios.length} ${comentarios.length === 1 ? "momento" : "momentos"}`
                  : "Resolviste los comentarios. Podés reenviar el curso desde Revisión."}</Typography>
                {comentarios.length > 0 && <Typography variant="body2">{detalle.devolucion && `"${detalle.devolucion.trim()}" `}Corregí lo marcado y volvé a enviar desde el paso 7.</Typography>}
              </Alert>}
              {editandoPublicado && <Alert severity="info" action={versionNueva ? <Button size="small" disabled={ocupado} onClick={() => setDescartar(true)}>Descartar cambios</Button> : undefined}>
                <Typography variant="subtitle2">Estás editando una versión nueva del curso publicado</Typography>
                La versión publicada se conserva hasta que se apruebe esta. Lo que cambies no se ve en la plataforma hasta entonces.
              </Alert>}
              <Box>
                <Typography variant="overline" color="text.secondary">Paso {paso + 1} de {pasos.length}</Typography>
                <Typography variant="h5" component="h2">{descripcionPaso.titulo}</Typography>
                <Typography variant="body2" color="text.secondary">{descripcionPaso.descripcion}</Typography>
              </Box>
              {comentarios.filter((m) => m.paso === paso + 1 && (paso !== 3 || (!datos.modulos.some((modulo) => modulo.id === m.id) && !(m.id === "video_integrador" && datos.video_integrador)))).map((m) => (
                <Alert key={m.id} severity="warning">
                  <Typography variant="subtitle2">{m.titulo}</Typography>
                  <Typography variant="body2">{m.comentario}</Typography>
                  <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", mt: 1 }}>
                    <Button size="small" variant="outlined" onClick={() => irA(m.paso - 1, m.id)}>Editar {m.paso === 4 ? "módulo" : "paso"}</Button>
                    <Button size="small" variant="outlined" disabled={ocupado} onClick={() => void actuar({ accion: "resolver", momento: m.id })}>Marcar como resuelto</Button>
                  </Stack>
                </Alert>
              ))}
              <Box component="fieldset" disabled={ocupado} sx={{ m: 0, p: 0, border: 0, minWidth: 0 }}>
                {paso === pasoRevision ? <RevisionArmado datos={datos} cambiar={cambiar} resultados={detalle.pasos} irA={irA} />
                  : <CamposDePaso paso={paso} datos={datos} cambiar={cambiar} cursoId={inicial.id}
                    disabled={ocupado} onLoading={setSubiendo} momento={momento} abrir={abrirMomento}
                    observados={comentarios.map((m) => m.id)} observacion={comentarioModulo} />}
              </Box>
            </Stack>
            <Divider />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "space-between", p: { xs: 2, md: 3 } }}>
              <Box>{paso > 0 && <Button disabled={ocupado} onClick={() => irA(paso - 1)}>Anterior: {pasos[paso - 1].titulo}</Button>}</Box>
              {paso < pasoRevision
                ? <Button variant="contained" disabled={ocupado} onClick={() => irA(paso + 1)}>Siguiente: {pasos[paso + 1].titulo}</Button>
                : <Button variant="contained" startIcon={<SendOutlinedIcon />} loading={accionEnCurso}
                  disabled={!completo || hayCambios() || guardando || subiendo || comentarios.length > 0 || detalle.estado_flujo === "aprobado"}
                  onClick={() => void actuar({ accion: "enviar" })}>{versionNueva ? "Enviar cambios a aprobación" : "Enviar para aprobación"}</Button>}
            </Stack>
          </Paper>
        </Stack>
      )}
      {!soloLectura && <HistorialCurso cursoId={detalle.id} />}
      <ConfirmDialog open={descartar} title="¿Descartar los cambios?"
        body={`Se borra la versión nueva de ${titulo} y el curso queda como está publicado. No se puede deshacer.`}
        confirmLabel="Descartar cambios" destructive loading={accionEnCurso}
        onClose={() => setDescartar(false)} onConfirm={() => void actuar({ accion: "descartar" })} />
      <ConfirmDialog
        open={salidaFallida && bloqueo.state === "blocked"}
        title="Hay cambios sin guardar"
        body="El guardado no se completó. Si salís ahora, se perderán los cambios pendientes."
        confirmLabel="Salir sin guardar"
        cancelLabel="Seguir editando"
        destructive
        onClose={() => { setSalidaFallida(false); bloqueo.reset?.(); }}
        onConfirm={() => bloqueo.proceed?.()}
      />
    </>
  );
}
