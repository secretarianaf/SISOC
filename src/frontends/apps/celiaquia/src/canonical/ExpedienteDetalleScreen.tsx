import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Box, Breadcrumbs, Button, Link, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { internal, loadProjection } from "./transport";
import {
  ArchivoDialog, ComentarioDialog, CorregirDialog, CruceDialog, EditarLegajoDialog, FamiliasDialog, HistorialDialog,
  MotivoDialog, RenaperDialog, RespuestaRenaperDialog, RespuestaSubsanacionDialog, type Run,
} from "./expedienteDetalle/Dialogs";
import { LegajoDetalle, safeHref, type LegajoDialog } from "./expedienteDetalle/LegajoDetalle";
import { RegistrosErroneos } from "./expedienteDetalle/RegistrosErroneos";
import { ErrorText, Modal, deleteNative, formatDate, postNative, postNativeJson, type NativeResult } from "./expedienteDetalle/native";
import { SearchableSelect } from "./expedienteDetalle/SearchableSelect";
import { clearTimedAlert, expedienteIdFromPath, queueTimedAlert, readTimedAlert } from "./expedienteDetalle/timedAlert";
import { AutoGrid, DefinitionList, Detail, Field, NoticeAlert, Panel, Term, ToneChip } from "./expedienteDetalle/ui";
import type { Detalle, Legajo, Notice } from "./expedienteDetalle/types";

type Dialog =
  | { kind: LegajoDialog; legajo: Legajo; campo?: string }
  | { kind: "cruce" | "finalizar" | "reabrir"; url: string }
  | { kind: "historial" }
  | { kind: "familias" };

function FinalizacionDialog({ reapertura, url, run, pending, error, onClose }: {
  reapertura: boolean; url: string; run: Run; pending: boolean; error: string; onClose: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reapertura && !motivo.trim()) return;
    const body = new FormData();
    if (reapertura) body.set("motivo", motivo.trim());
    void run(() => postNative(url, body));
  };

  return <Modal title={reapertura ? "Reabrir expediente" : "Finalizar expediente"} onClose={onClose}>
    <form onSubmit={onSubmit}>
      {reapertura
        ? <Field label="Motivo de reapertura" name="motivo" required multiline minRows={3} value={motivo} onChange={(event) => setMotivo(event.target.value)} />
        : <p>El expediente quedará en solo lectura excepto para Coordinación. Para reprocesar el cruce habrá que reabrirlo.</p>}
      <ErrorText error={error} />
      <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1, justifyContent: "flex-end", mt: 1 }}>
        <Button type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" variant="contained" disabled={pending || (reapertura && !motivo.trim())}>
          {reapertura ? "Confirmar reapertura" : "Confirmar finalización"}
        </Button>
      </Stack>
    </form>
  </Modal>;
}

const ICONOS = { familia: "👨‍👩‍👧‍👦", adulto: "👨‍👩", menor: "👶" } as const;

function useProjection() {
  const [data, setData] = useState<Detalle | null>(null);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    try {
      const body = await loadProjection<Detalle>(undefined, current.signal);
      if (body.version !== 1 || !Array.isArray(body.legajos)) throw new Error("El expediente no es compatible con esta versión.");
      setData(body);
      setError("");
    } catch (cause) {
      if (!current.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudo cargar el expediente.");
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reload only sets state after its awaited fetch.
    void reload();
    const onPop = () => void reload();
    window.addEventListener("popstate", onPop);
    return () => { window.removeEventListener("popstate", onPop); controller.current?.abort(); };
  }, [reload]);
  return { data, error, reload };
}

/** A success alert queued before a reload, shown until it expires (native `getTimedAlert`). */
function useTimedAlert() {
  const [expedienteId] = useState(() => expedienteIdFromPath());
  const [alert, setAlert] = useState(() => readTimedAlert(expedienteId));
  useEffect(() => {
    if (!alert) return undefined;
    const timer = setTimeout(() => { clearTimedAlert(expedienteId); setAlert(null); }, Math.max(0, alert.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [alert, expedienteId]);
  return alert;
}

/**
 * "Procesar Expediente" with the native simulated counter: the total is the
 * number of preview rows and the counter advances every 200 ms in about 20
 * steps until the native response arrives (static/custom/js/expediente_detail.js).
 */
function ProcesarButton({ url, total, run, disabled }: { url: string; total: number; run: Run; disabled: boolean }) {
  const [progress, setProgress] = useState<{ current: number; done: boolean } | null>(null);
  const procesar = async () => {
    let current = 0;
    setProgress({ current, done: false });
    const step = Math.max(1, Math.floor(total / 20));
    const timer = setInterval(() => {
      current = Math.min(current + step, total);
      setProgress({ current, done: false });
    }, 200);
    const ok = await run(() => postNative(url), (data) => {
      const base = String(data.alerta_resumen || data.message || `Se crearon ${data.creados ?? "-"} legajos y el expediente pasó a EN ESPERA.`);
      const errores = Number(data.errores || 0);
      if (errores === 0 && Number(data.creados ?? 0) > 0) queueTimedAlert(expedienteIdFromPath(), "success", base);
      return { tone: errores > 0 ? "warning" : "success", text: `¡Listo! ${base}${errores ? ` ${errores} errores.` : ""}` };
    });
    clearInterval(timer);
    if (!ok) { setProgress(null); return; }
    setProgress({ current: total, done: true });
    setTimeout(() => setProgress(null), 2000);
  };
  const label = !progress ? "Procesar Expediente" : progress.done ? `✓ Completado ${total} / ${total} registros` : `Procesando ${progress.current} / ${total} registros...`;
  return <Button type="button" variant="contained" sx={{ mt: 2 }} disabled={disabled || Boolean(progress)} aria-busy={Boolean(progress && !progress.done)} onClick={() => void procesar()}>{label}</Button>;
}

export function ExpedienteDetalleScreen() {
  const { data, error: loadError, reload } = useProjection();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState("");
  const timed = useTimedAlert();
  const novedades = data?.novedades;
  useEffect(() => {
    if (novedades?.ids.length) {
      // Si falla la lectura, la bandeja conserva la novedad.
      void postNativeJson(novedades.url, { ids: novedades.ids }).catch(() => {});
    }
  }, [novedades]);

  // Django messages arrive once per projection; show them with the local notices.
  const serverNotices = useMemo<Notice[]>(() => [
    ...(timed ? [{ tone: timed.kind as Notice["tone"], text: timed.message }] : []),
    ...(data?.messages ?? []).map((m) => ({ tone: (m.level === "error" ? "danger" : m.level) as Notice["tone"], text: m.text })),
  ], [data, timed]);

  const navigate = useCallback((href: string) => {
    window.history.pushState({}, "", internal(href));
    void reload();
  }, [reload]);

  const closeDialog = useCallback(() => { setDialog(null); setError(""); }, []);

  const run: Run = useCallback(async (task, success) => {
    if (pending || uncertain) return false;
    setPending(true); setError("");
    try {
      const result = await task();
      if (result === undefined) return false; // cancelled by the user before dispatch
      const notice = success ? success(result) : String(result.message ?? "Acción realizada.");
      setNotices([typeof notice === "string" ? { tone: "success", text: notice } : notice]);
      setDialog(null);
      await reload();
      return true;
    } catch (cause) {
      // A transport failure after dispatch may have been committed: never retry.
      if (cause instanceof TypeError) setUncertain(true);
      setError(cause instanceof Error ? cause.message : "No se pudo completar la acción.");
      return false;
    } finally { setPending(false); }
  }, [pending, uncertain, reload]);

  const legajos = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!data || !term) return data?.legajos ?? [];
    return data.legajos.filter((leg) => `${leg.id} ${leg.nombre} ${leg.apellido} ${leg.documento}`.toLowerCase().includes(term));
  }, [data, search]);

  if (!data) return <Box><Typography variant="h5" component="h1" gutterBottom>Expediente</Typography>{loadError ? <NoticeAlert tone="danger">{loadError}</NoticeAlert> : <p role="status">Cargando…</p>}</Box>;

  const { expediente, actions, roles } = data;
  const equipo = expediente.equipo_tecnico ?? [];
  const candidatos = data.tecnicos.filter((persona) => !equipo.some((activo) => activo.id === persona.id));
  const disabled = pending || uncertain;
  const common = { onClose: closeDialog, run, pending, error };
  const simplePost = (url: string, body?: FormData, fallback = "Acción realizada.") => void run(() => postNative(url, body), (r) => String(r.alerta_resumen ?? r.message ?? fallback));
  const handlers = {
    disabled,
    open: (kind: LegajoDialog, legajo: Legajo, campo?: string) => { setError(""); setDialog({ kind, legajo, campo }); },
    aprobar: (legajo: Legajo) => { const body = new FormData(); body.append("accion", "APROBAR"); simplePost(legajo.actions.revisar!, body, "Legajo aprobado."); },
    confirmarSubsanacion: (legajo: Legajo) => { const body = new FormData(); body.append("legajo_id", String(legajo.id)); simplePost(legajo.actions.confirmar_subsanacion!, body, "Subsanación confirmada."); },
  };
  const eliminarLegajo = (legajo: Legajo) => void run(async () => {
    const preview = new FormData(); preview.append("accion", "ELIMINAR"); preview.append("preview", "1");
    let message = "¿Estás seguro de que querés dar de baja este legajo?";
    try {
      const data = await postNative(legajo.actions.eliminar!, preview);
      const summary = data.preview as { total_afectados: number; desglose_por_modelo?: { modelo: string; cantidad: number }[] } | undefined;
      if (summary) message = `Se aplicará baja lógica en cascada.\nTotal afectados: ${summary.total_afectados}\n${(summary.desglose_por_modelo ?? []).map((i) => `- ${i.modelo}: ${i.cantidad}`).join("\n")}`;
      const aviso = data.menores_sin_responsable as { mensaje?: string; detalle?: string[] } | undefined;
      if (aviso?.mensaje) message += `\n\n⚠️ ${aviso.mensaje}${aviso.detalle?.length ? `\n${aviso.detalle.map((d) => `- ${d}`).join("\n")}` : ""}`;
    } catch { /* the native flow also asks the generic question when the preview fails */ }
    if (!window.confirm(message)) return undefined;
    const body = new FormData(); body.append("accion", "ELIMINAR");
    return postNative(legajo.actions.eliminar!, body) as Promise<NativeResult>;
  }, (r) => String(r.message ?? "Legajo eliminado."));
  const asignar = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    simplePost(actions.asignar_tecnico!, new FormData(event.currentTarget), "Técnico asignado.");
  };
  const toggle = (id: number) => setExpanded((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const setPreviewLimit = (value: string) => {
    const params = new URLSearchParams(window.location.search);
    params.set("preview_limit", value);
    navigate(`${window.location.pathname}?${params}`);
  };

  const btn = { type: "button", variant: "outlined", size: "small" } as const;
  const heading = (id: string, text: ReactNode) => <Typography variant="h6" component="h2" id={id}>{text}</Typography>;
  const rowHead = { direction: "row", useFlexGap: true, sx: { flexWrap: "wrap", gap: 1, alignItems: "center", justifyContent: "space-between", mb: 1 } } as const;
  const hideSm = { display: { xs: "none", sm: "table-cell" } };
  const small = (text: string) => text.length > 80 ? `${text.slice(0, 79)}…` : text;

  return <Box>
    <Breadcrumbs aria-label="Ruta de navegación" sx={{ mb: 1 }}><Link href="/celiaquia/expedientes/">Expedientes</Link><Typography component="span" color="text.primary">Expediente</Typography></Breadcrumbs>
    <Typography variant="h5" component="h1" gutterBottom>Expediente {expediente.numero !== "-" ? expediente.numero : `#${expediente.id}`}</Typography>

    <Stack direction="row" useFlexGap role="group" aria-label="Acciones del expediente" sx={{ flexWrap: "wrap", gap: 1, my: 2 }}>
      {actions.editar && <Button {...btn} href={internal(actions.editar)}>Editar Metadatos</Button>}
      {expediente.excel && <Button {...btn} href={internal(expediente.excel.url)}>Descargar Excel Provincia</Button>}
      {actions.nomina_sintys && <Button {...btn} href={internal(actions.nomina_sintys)}>Descargar nómina Sintys</Button>}
      {actions.historial && <Button {...btn} onClick={() => setDialog({ kind: "historial" })}>Ver Historial</Button>}
      {actions.familias && <Button {...btn} onClick={() => setDialog({ kind: "familias" })}>Ver Familias</Button>}
      {actions.subir_cruce && <Button {...btn} disabled={disabled} onClick={() => setDialog({ kind: "cruce", url: actions.subir_cruce! })}>Subir Excel de Documentos (Cruce)</Button>}
      {actions.reprocesar_cruce && <Button {...btn} disabled={disabled} onClick={() => setDialog({ kind: "cruce", url: actions.reprocesar_cruce! })}>Reprocesar cruce</Button>}
      {actions.finalizar && <Button {...btn} disabled={disabled} onClick={() => setDialog({ kind: "finalizar", url: actions.finalizar! })}>Finalizar expediente</Button>}
      {actions.reabrir && <Button {...btn} disabled={disabled} onClick={() => setDialog({ kind: "reabrir", url: actions.reabrir! })}>Reabrir expediente</Button>}
      {actions.padron_final && <Button {...btn} href={internal(actions.padron_final)}>Descargar nómina aprobados</Button>}
    </Stack>

    <div aria-live="polite">{[...serverNotices, ...notices].map((n, i) => <NoticeAlert key={i} tone={n.tone}>{n.text}</NoticeAlert>)}</div>
    {error && !dialog && <NoticeAlert tone="danger">{error}</NoticeAlert>}
    {uncertain && <NoticeAlert tone="warning" role="alert">Resultado incierto. Recargue la página antes de volver a operar.</NoticeAlert>}

    {data.cupo && <Panel labelledBy="ed-cupo">{heading("ed-cupo", `Provincial de ${expediente.provincia}`)}
      <Box sx={{ mt: 1 }}><AutoGrid min={140} gap={1.5}>{([["Total asignado", data.cupo.total_asignado], ["Usados", data.cupo.usados], ["Disponibles", data.cupo.disponibles], ["Fuera de cupo", data.cupo.fuera]] as const).map(([label, value]) =>
        <Box key={label} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.5 }}><Typography variant="body2" component="span" color="text.secondary">{label}</Typography><Typography variant="h5" component="strong" sx={{ display: "block" }}>{value}</Typography></Box>)}</AutoGrid></Box>
    </Panel>}
    {data.alertas.map((alerta, i) => <NoticeAlert key={i} tone={alerta.style} role="alert">{alerta.text}</NoticeAlert>)}

    <Panel labelledBy="ed-detalle">
      {heading("ed-detalle", <>Detalle del Expediente <ToneChip label={`ID #${expediente.id}`} /></>)}
      <Box sx={{ mt: 1 }}><Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, columnGap: 4, rowGap: 1 }}>
        <DefinitionList>
          <Term>ID del expediente</Term><Detail>{expediente.id}</Detail>
          <Term>Numero de expediente</Term><Detail>{expediente.numero}</Detail>
          <Term>Estado</Term><Detail>{expediente.estado_display}</Detail>
          <Term>Fecha de creacion</Term><Detail>{formatDate(expediente.fecha_creacion)}</Detail>
          {expediente.excel && <><Term>Excel original</Term><Detail><Link href={internal(expediente.excel.url)} target="_blank" rel="noopener noreferrer">{expediente.excel.nombre}</Link>
            {expediente.excel.audit && <><Typography variant="caption" color="text.secondary" component="div">Cargado por {expediente.excel.cargado_por ?? "-"}{expediente.excel.cargado_en && ` el ${formatDate(expediente.excel.cargado_en, true)}`}</Typography>
              <Typography variant="caption" color="text.secondary" component="div">Procesado por {expediente.excel.procesado_por ?? "-"}{expediente.excel.procesado_en && ` el ${formatDate(expediente.excel.procesado_en, true)}`}</Typography></>}</Detail></>}
          {expediente.documento_url && <><Term>PRD generado</Term><Detail><Link href={safeHref(expediente.documento_url)} target="_blank" rel="noopener noreferrer">ver documento</Link></Detail></>}
        </DefinitionList>
        <DefinitionList>
          <Term>Provincia</Term><Detail>{expediente.provincia}</Detail>
          <Term>Técnicos asignados</Term><Detail>{equipo.length ? equipo.map((persona) => <Box key={persona.id} component="span" sx={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", mr: 1 }}>
            <ToneChip label={persona.name} />
            {actions.asignar_tecnico && equipo.length > 1 && <Button type="button" size="small" color="inherit" disabled={disabled} aria-label={`Quitar a ${persona.name}`} onClick={() => void run(
              () => deleteNative(`${actions.asignar_tecnico}?tecnico_id=${persona.id}`),
              () => "Técnico removido.",
            )}>Quitar</Button>}
          </Box>) : "No asignado"}</Detail>
        </DefinitionList>
      </Box></Box>
    </Panel>

    {data.fuera_de_cupo.length > 0 && <Panel labelledBy="ed-fuera">{heading("ed-fuera", "Lista de espera (Fuera de cupo)")}
      <TableContainer><Table size="small"><TableHead><TableRow><TableCell scope="col">CUIL</TableCell><TableCell scope="col">Nombre</TableCell><TableCell scope="col">Apellido</TableCell></TableRow></TableHead><TableBody>{data.fuera_de_cupo.map((l) => <TableRow key={l.id}><TableCell>{l.documento}</TableCell><TableCell>{l.nombre}</TableCell><TableCell>{l.apellido}</TableCell></TableRow>)}</TableBody></Table></TableContainer>
    </Panel>}

    {data.preview ? <Panel labelledBy="ed-preview">
      <Stack {...rowHead}>{heading("ed-preview", "Vista previa del Excel")}
        <Field select label="Registros a leer del Excel" value={data.preview.limit} onChange={(e) => setPreviewLimit(e.target.value)} sx={{ width: "auto", minWidth: 220, m: 0 }}>{data.preview.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Field></Stack>
      <TableContainer tabIndex={0} role="region" aria-label="Vista previa del Excel"><Table size="small"><TableHead><TableRow>{data.preview.headers.map((h) => <TableCell key={h} scope="col">{h.charAt(0).toUpperCase() + h.slice(1)}</TableCell>)}</TableRow></TableHead>
        <TableBody>{data.preview.rows.map((row, i) => <TableRow key={i}>{row.map((cell, j) => <TableCell key={j}>{cell}</TableCell>)}</TableRow>)}</TableBody></Table></TableContainer>
      {data.preview.procesar && <ProcesarButton url={data.preview.procesar} total={data.preview.rows.length} run={run} disabled={disabled} />}
    </Panel> : data.preview_error ? <NoticeAlert tone="danger">{data.preview_error}</NoticeAlert> : null}

    <Panel labelledBy="ed-legajos">
      <Stack {...rowHead}>{heading("ed-legajos", <>Legajos <ToneChip label={`${data.legajos_total} persona${data.legajos_total === 1 ? "" : "s"}`} title="Cantidad total de personas asociadas al expediente" /></>)}
        <Field label="Buscar legajos" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por ID, nombre, apellido o CUIL..." sx={{ width: { xs: "100%", sm: 320 }, m: 0 }} /></Stack>
      {data.legajos.length === 0 ? <p>No hay legajos cargados.</p> : <TableContainer tabIndex={0} role="region" aria-label="Legajos del expediente"><Table size="small">
        <TableHead><TableRow><TableCell scope="col">ID</TableCell><TableCell scope="col">Beneficiario</TableCell><TableCell scope="col">Estado</TableCell><TableCell scope="col" sx={hideSm}>Archivos</TableCell><TableCell scope="col" sx={hideSm}>Observaciones</TableCell><TableCell scope="col">Acciones</TableCell></TableRow></TableHead>
        <TableBody>{legajos.map((leg) => <Fragment key={leg.id}>
          <TableRow>
            <TableCell>#{leg.id}</TableCell>
            <TableCell><Box sx={leg.es_hijo ? { pl: 2.5 } : undefined}>
              <strong>{leg.es_hijo && "└─ "}<span aria-hidden="true">{ICONOS[leg.icono]} </span>{leg.nombre} {leg.apellido}</strong>
              <Typography variant="caption" color="text.secondary" component="div">CUIL: {leg.documento}</Typography>
              {leg.badges.map((b) => <ToneChip key={b.text} label={b.text} tone={b.tone} />)}
              {leg.hijos_texto && <Typography variant="caption" color="text.secondary" component="div">{leg.hijos_texto}</Typography>}
              {leg.alertas.map((a) => <div key={a}><ToneChip label={`⚠️ ${a}`} tone="danger" /></div>)}
            </Box></TableCell>
            <TableCell><ToneChip label={leg.estado} estado={leg.estado} /></TableCell>
            <TableCell sx={hideSm}>{leg.documentos.map((d) => <ToneChip key={d.label} tone={d.cargado ? "success" : "warning"} title={`${d.nombre} (${d.cargado ? "cargado" : "pendiente"})`} label={d.nombre.length > 24 ? `${d.nombre.slice(0, 23)}…` : d.nombre} />)}</TableCell>
            <TableCell sx={hideSm}>{leg.observacion.texto ? <>{leg.observacion.titulo && <Typography variant="caption" color="text.secondary" component="small" sx={{ display: "block" }}>{leg.observacion.titulo}</Typography>}<Typography variant="caption" color="text.secondary" component="small">{small(leg.observacion.texto)}</Typography></>
              : leg.subsanacion_motivo ? <Typography variant="caption" color="text.secondary" component="small">{small(leg.subsanacion_motivo)}</Typography> : null}</TableCell>
            <TableCell>
              <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 0.5 }}>
                <Button {...btn} aria-expanded={expanded.has(leg.id)} onClick={() => toggle(leg.id)} aria-label={`Ver detalle de ${leg.nombre} ${leg.apellido}`}>Ver</Button>
                {leg.actions.editar && <Button {...btn} disabled={disabled} onClick={() => handlers.open("editar", leg)} aria-label={`Editar datos del legajo de ${leg.nombre} ${leg.apellido}`}>Editar</Button>}
                {leg.actions.eliminar && <Button {...btn} disabled={disabled} onClick={() => eliminarLegajo(leg)} aria-label={`Eliminar legajo de ${leg.nombre} ${leg.apellido}`}>Eliminar</Button>}
              </Stack>
            </TableCell>
          </TableRow>
          {expanded.has(leg.id) && <TableRow><TableCell colSpan={6}><LegajoDetalle legajo={leg} isProvincial={roles.provincial} handlers={handlers} /></TableCell></TableRow>}
        </Fragment>)}</TableBody>
      </Table>{legajos.length === 0 && <p>Ningún legajo coincide con la búsqueda.</p>}</TableContainer>}
      {actions.confirmar_envio && <Stack direction="row" sx={{ justifyContent: "flex-end", mt: 1 }}><Button type="button" variant="contained" disabled={disabled} onClick={() => simplePost(actions.confirmar_envio!, undefined, "Envío confirmado.")}>Confirmar Envío</Button></Stack>}
    </Panel>

    {data.registros_erroneos.length > 0 && <RegistrosErroneos registros={data.registros_erroneos} catalogos={data.catalogos} reprocesarUrl={actions.reprocesar_errores} run={run} disabled={disabled} readOnly={data.flags.expediente_bloqueado} />}

    {actions.asignar_tecnico && candidatos.length > 0 && <Panel labelledBy="ed-asignar">{heading("ed-asignar", "Agregar técnico")}
      <Box component="form" onSubmit={asignar} sx={{ maxWidth: 420 }}><SearchableSelect label="Seleccionar Técnico:" searchLabel="Buscar Técnico" name="tecnico_id" required options={candidatos.map((t) => ({ value: String(t.id), label: t.name }))} />
        <Button type="submit" variant="contained" sx={{ mt: 1 }} disabled={disabled}>Asignar</Button></Box>
    </Panel>}

    {dialog?.kind === "historial" && <HistorialDialog historial={data.historial} onClose={closeDialog} onNavigate={navigate} />}
    {dialog?.kind === "familias" && <FamiliasDialog legajos={data.legajos} onClose={closeDialog} />}
    {dialog?.kind === "cruce" && <CruceDialog url={dialog.url} {...common} />}
    {(dialog?.kind === "finalizar" || dialog?.kind === "reabrir") && <FinalizacionDialog reapertura={dialog.kind === "reabrir"} url={dialog.url} {...common} pending={disabled} />}
    {dialog && "legajo" in dialog && <>
      {(dialog.kind === "rechazar" || dialog.kind === "subsanar") && <MotivoDialog kind={dialog.kind === "rechazar" ? "RECHAZAR" : "SUBSANAR"} legajo={dialog.legajo} complementaria={data.complementaria} {...common} />}
      {dialog.kind === "corregir" && <CorregirDialog legajo={dialog.legajo} {...common} />}
      {dialog.kind === "archivo" && <ArchivoDialog legajo={dialog.legajo} campo={dialog.campo ?? dialog.legajo.archivos[0]?.campo ?? "archivo2"} {...common} />}
      {dialog.kind === "respuesta" && <RespuestaSubsanacionDialog legajo={dialog.legajo} {...common} />}
      {dialog.kind === "renaper-respuesta" && <RespuestaRenaperDialog legajo={dialog.legajo} {...common} />}
      {dialog.kind === "renaper" && <RenaperDialog legajo={dialog.legajo} onClose={closeDialog} />}
      {dialog.kind === "editar" && <EditarLegajoDialog legajo={dialog.legajo} catalogos={data.catalogos} {...common} />}
      {dialog.kind === "comentario" && <ComentarioDialog legajo={dialog.legajo} comentarios={data.comentarios} {...common} />}
    </>}
  </Box>;
}
