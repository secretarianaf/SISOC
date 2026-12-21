import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import {
  Alert as MuiAlert, Box, Breadcrumbs, Button, Chip, Dialog, DialogActions, DialogContent, IconButton,
  Link, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import { CanonicalError, internal, loadProjection, sendNative } from "./transport";

type Message = { level: string; text: string };
type Metrics = { total_asignado: number; usados: number; disponibles: number; fuera: number };
type DashboardRow = {
  provincia: { id: number; nombre: string };
  total_asignado: number | null; usados: number | null; disponibles: number | null; fuera: number | null;
  url: string;
};
type DashboardData = { version: number; rows: DashboardRow[]; urls: { expedientes: string }; messages: Message[] };

type Person = {
  id: number; documento: string; nombre: string; apellido: string;
  revision_tecnico: string; resultado_sintys: string; estado_cupo: string; es_titular_activo: boolean;
};
type Action = { kind: "suspender" | "reactivar" | "baja"; url: string };
type Legajo = Person & { expediente: string; actions: Action[] };
type Movimiento = {
  id: number; fecha: string; tipo: string; delta: number; motivo: string | null; usuario: string;
  expediente: string; legajo: Person | null;
};
type FormField = { name: string; label: string; required: boolean };
type ProvinceData = {
  version: number;
  provincia: { id: number; nombre: string };
  metrics: Metrics | null;
  ocupados: Legajo[]; suspendidos: Legajo[]; lista_espera: Legajo[];
  movimientos: Movimiento[];
  forms: { baja: FormField; suspender: FormField };
  urls: { dashboard: string; config: string; pagos: string; crear_pago: string };
  csrf_token: string;
  messages: Message[];
};

type Alert = { kind: "success" | "warning" | "danger"; text: string };

type ChipColor = "default" | "success" | "error" | "primary" | "warning";
const REVISION: Record<string, ChipColor> = { APROBADO: "success", RECHAZADO: "error" };
const SINTYS: Record<string, ChipColor> = { MATCH: "success", NO_MATCH: "error" };
const ESTADO: Record<string, ChipColor> = { DENTRO: "primary", FUERA: "warning" };
const TIPO: Record<string, ChipColor> = { ALTA: "success", BAJA: "error", SUSPENDIDO: "warning" };

function StatusChip({ value, map }: { value?: string; map: Record<string, ChipColor> }) {
  if (!value) return null;
  return <Chip size="small" label={value} color={map[value] ?? "default"} />;
}

function ActiveChip({ active }: { active: boolean | undefined }) {
  return <Chip size="small" label={active ? "Sí" : "No"} color={active ? "success" : "default"} />;
}

function useProjection<T extends { version: number }>() {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    loadProjection<T>(undefined, controller.signal)
      .then((body) => {
        if (body.version !== 1) throw new Error("La pantalla no es compatible con esta versión.");
        setData(body);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof CanonicalError || cause instanceof Error ? cause.message : "No se pudo cargar la pantalla.");
      });
    return () => controller.abort();
  }, []);
  return { data, error };
}

const SEVERITY: Record<string, "error" | "warning" | "info" | "success"> = { error: "error", danger: "error", warning: "warning", success: "success", info: "info", debug: "info" };

function DjangoMessages({ messages }: { messages: Message[] }) {
  if (!messages.length) return null;
  return <Stack spacing={1} sx={{ mb: 2 }} aria-live="polite">{messages.map((message, index) => (
    <MuiAlert key={index} severity={SEVERITY[message.level] ?? "info"} role={message.level === "error" ? "alert" : "status"}>{message.text}</MuiAlert>
  ))}</Stack>;
}

function Loading({ title, error }: { title: string; error: string }) {
  return <Box>
    <Typography variant="h5" component="h1" gutterBottom>{title}</Typography>
    {error ? <MuiAlert severity="error" role="alert">{error}</MuiAlert> : <p role="status">Cargando…</p>}
  </Box>;
}

const dash = (value: number | null) => value ?? "—";

const regionSx = { overflowX: "auto" } as const;

export function CuposScreen() {
  const { data, error } = useProjection<DashboardData>();
  if (!data) return <Loading title="Cupos por provincia" error={error} />;
  return <Box>
    <Breadcrumbs aria-label="Ruta de navegación" sx={{ mb: 1 }}>
      <Link href={internal(data.urls.expedientes)}>Expedientes</Link>
      <Typography color="text.primary" aria-current="page">Cupos</Typography>
    </Breadcrumbs>
    <Typography variant="h5" component="h1" sx={{ mb: 2 }}>Cupos por provincia</Typography>
    <DjangoMessages messages={data.messages} />
    <TableContainer component={Paper} role="region" aria-label="Cupos por provincia" tabIndex={0}>
      <Table size="small">
        <TableHead><TableRow>
          <TableCell scope="col">Provincia</TableCell>
          <TableCell scope="col" align="right">Total asignado</TableCell>
          <TableCell scope="col" align="right">Usados</TableCell>
          <TableCell scope="col" align="right">Disponibles</TableCell>
          <TableCell scope="col" align="right">Fuera de cupo</TableCell>
          <TableCell scope="col" align="right">Acciones</TableCell>
        </TableRow></TableHead>
        <TableBody>
          {data.rows.map((row) => <TableRow key={row.provincia.id} hover>
            <TableCell>{row.provincia.nombre}</TableCell>
            <TableCell align="right">{row.total_asignado !== null ? row.total_asignado : <Chip size="small" label="Sin configurar" />}</TableCell>
            <TableCell align="right">{dash(row.usados)}</TableCell>
            <TableCell align="right">{dash(row.disponibles)}</TableCell>
            <TableCell align="right">{dash(row.fuera)}</TableCell>
            <TableCell align="right">
              <Button variant="outlined" size="small" href={internal(row.url)} aria-label={`Ver cupo de ${row.provincia.nombre}`}>Ver</Button>
            </TableCell>
          </TableRow>)}
          {data.rows.length === 0 && <TableRow><TableCell colSpan={6} align="center" sx={{ color: "text.secondary" }}>No hay provincias para mostrar.</TableCell></TableRow>}
        </TableBody>
      </Table>
    </TableContainer>
  </Box>;
}

function Modal({ title, wide, onClose, children, footer, onSubmit }: {
  title: string; wide?: boolean; onClose: () => void; children: ReactNode; footer: ReactNode; onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const titleId = useId();
  const content = <>
    <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 1, px: 3, py: 2 }}>
      <Typography variant="h6" component="h2" id={titleId}>{title}</Typography>
      <IconButton onClick={onClose} aria-label="Cerrar" size="small">×</IconButton>
    </Stack>
    <DialogContent dividers>{children}</DialogContent>
    <DialogActions sx={{ flexWrap: "wrap", gap: 1 }}>{footer}</DialogActions>
  </>;
  // MUI Dialog traps focus, closes on Escape or backdrop click and restores focus on close.
  return <Dialog open onClose={onClose} fullWidth maxWidth={wide ? "xl" : "sm"} aria-labelledby={titleId}
    slotProps={onSubmit ? { paper: { component: "form", onSubmit, noValidate: true } as object } : undefined}>
    {content}
  </Dialog>;
}

type TableConfig = { revision?: boolean; resultado?: boolean; activo?: boolean; actions?: boolean };

function matches(row: Legajo, query: string) {
  const q = query.trim().toLowerCase();
  return !q || [row.documento, row.nombre, row.apellido, row.expediente].some((value) => value.toLowerCase().includes(q));
}

const ACTION_LABEL = { suspender: "Suspender", reactivar: "Reactivar", baja: "Baja" } as const;
const ACTION_COLOR = { suspender: "warning", reactivar: "success", baja: "error" } as const;

function CupoTable({ title, filterLabel, rows, empty, config, disabled, onAction }: {
  title: string; filterLabel: string; rows: Legajo[]; empty: string; config: TableConfig; disabled: boolean;
  onAction: (row: Legajo, action: Action) => void;
}) {
  const [query, setQuery] = useState("");
  const visible = rows.filter((row) => matches(row, query));
  const columns = 5 + Number(!!config.revision) + Number(!!config.resultado) + Number(!!config.activo) + Number(!!config.actions);
  return <Paper component="section" variant="outlined" sx={{ mt: 2, overflow: "hidden" }}>
    <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, justifyContent: "space-between", alignItems: "center", p: 1.5, bgcolor: "action.hover" }}>
      <Typography variant="subtitle1" component="h2">{title}</Typography>
      <TextField type="search" size="small" value={query} onChange={(event) => setQuery(event.target.value)}
        placeholder="Filtrar por CUIL, nombre o expediente" sx={{ minWidth: { sm: 280 }, maxWidth: "100%" }}
        slotProps={{ htmlInput: { "aria-label": filterLabel } }} />
    </Stack>
    <TableContainer role="region" aria-label={`Tabla: ${title}`} tabIndex={0} sx={regionSx}>
      <Table size="small" aria-label={title}>
        <TableHead><TableRow>
          <TableCell scope="col">CUIL</TableCell><TableCell scope="col">Nombre</TableCell><TableCell scope="col">Apellido</TableCell><TableCell scope="col">Expediente</TableCell>
          {config.revision && <TableCell scope="col">Revisión</TableCell>}
          {config.resultado && <TableCell scope="col">Resultado</TableCell>}
          <TableCell scope="col">Estado cupo</TableCell>
          {config.activo && <TableCell scope="col">Activo</TableCell>}
          {config.actions && <TableCell scope="col" align="right">Acciones</TableCell>}
        </TableRow></TableHead>
        <TableBody>
          {visible.map((row) => <TableRow key={row.id} hover>
            <TableCell>{row.documento}</TableCell><TableCell>{row.nombre}</TableCell><TableCell>{row.apellido}</TableCell><TableCell>{row.expediente}</TableCell>
            {config.revision && <TableCell><StatusChip value={row.revision_tecnico} map={REVISION} /></TableCell>}
            {config.resultado && <TableCell><StatusChip value={row.resultado_sintys} map={SINTYS} /></TableCell>}
            <TableCell><StatusChip value={row.estado_cupo} map={ESTADO} /></TableCell>
            {config.activo && <TableCell><ActiveChip active={row.es_titular_activo} /></TableCell>}
            {config.actions && <TableCell align="right">
              <Stack direction="row" sx={{ gap: 0.5, justifyContent: "flex-end", flexWrap: "wrap" }}>
                {row.actions.map((action) => (
                  <Button key={action.kind} type="button" size="small" variant="outlined" color={ACTION_COLOR[action.kind]} disabled={disabled}
                    aria-label={`${ACTION_LABEL[action.kind]} ${row.documento}`} onClick={() => onAction(row, action)}>{ACTION_LABEL[action.kind]}</Button>
                ))}
              </Stack>
            </TableCell>}
          </TableRow>)}
          {rows.length === 0 && <TableRow><TableCell colSpan={columns} align="center" sx={{ color: "text.secondary" }}>{empty}</TableCell></TableRow>}
        </TableBody>
      </Table>
    </TableContainer>
  </Paper>;
}

function Historico({ data, onClose }: { data: ProvinceData; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const rows = data.movimientos.filter((m) => !q || (m.legajo?.documento ?? "").toLowerCase().includes(q));
  return <Modal title={`Histórico de movimientos — ${data.provincia.nombre}`} wide onClose={onClose}
    footer={<Button type="button" onClick={onClose}>Cerrar</Button>}>
    <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, justifyContent: "space-between", alignItems: "center", mb: 2 }}>
      <Typography variant="body2" color="text.secondary">Se listan altas/bajas/ajustes y estado actual de cada legajo.</Typography>
      <TextField label="Filtrar histórico" type="search" size="small" autoFocus value={query} onChange={(event) => setQuery(event.target.value)}
        placeholder="Filtrar por CUIL" sx={{ minWidth: { sm: 240 }, maxWidth: "100%" }} />
    </Stack>
    <TableContainer role="region" aria-label="Histórico de movimientos" tabIndex={0} sx={regionSx}>
      <Table size="small" aria-label="Histórico de movimientos">
        <TableHead><TableRow>
          {["Fecha", "CUIL", "Nombre", "Apellido", "Expediente", "Movimiento", "Motivo", "Usuario", "Revisión", "Resultado", "Estado cupo", "Activo"].map((label) => <TableCell key={label} scope="col">{label}</TableCell>)}
        </TableRow></TableHead>
        <TableBody>
          {rows.map((m) => <TableRow key={m.id} hover>
            <TableCell>{m.fecha}</TableCell><TableCell>{m.legajo?.documento}</TableCell><TableCell>{m.legajo?.nombre}</TableCell><TableCell>{m.legajo?.apellido}</TableCell><TableCell>{m.expediente}</TableCell>
            <TableCell><StatusChip value={m.tipo} map={TIPO} />{m.delta ? <Typography component="small" variant="caption" color="text.secondary"> ({m.delta})</Typography> : null}</TableCell>
            <TableCell sx={{ whiteSpace: "normal", wordBreak: "break-word" }}>{m.motivo ?? "-"}</TableCell>
            <TableCell>{m.usuario}</TableCell>
            <TableCell><StatusChip value={m.legajo?.revision_tecnico} map={REVISION} /></TableCell>
            <TableCell><StatusChip value={m.legajo?.resultado_sintys} map={SINTYS} /></TableCell>
            <TableCell><StatusChip value={m.legajo?.estado_cupo} map={ESTADO} /></TableCell>
            <TableCell><ActiveChip active={m.legajo?.es_titular_activo} /></TableCell>
          </TableRow>)}
          {data.movimientos.length === 0 && <TableRow><TableCell colSpan={12} align="center" sx={{ color: "text.secondary" }}>No hay movimientos registrados.</TableCell></TableRow>}
        </TableBody>
      </Table>
    </TableContainer>
  </Modal>;
}

type DialogState = { kind: "config" } | { kind: "historico" } | { kind: "suspender" | "baja"; row: Legajo; url: string } | null;

const SUCCESS = {
  suspender: "Suspensión registrada y cupo actualizado.",
  baja: "Baja registrada y cupo actualizado.",
  reactivar: "Titular reactivado.",
} as const;
const FAILURE = {
  suspender: "No se pudo suspender el legajo.",
  baja: "No se pudo dar de baja el legajo.",
  reactivar: "No se pudo reactivar el legajo.",
} as const;

export function CupoProvinciaScreen() {
  const { data, error } = useProjection<ProvinceData>();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [alert, setAlert] = useState<Alert | null>(null);
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [total, setTotal] = useState("");
  const [motivo, setMotivo] = useState("");
  const [dialogError, setDialogError] = useState("");

  if (!data) return <Loading title="Cupo" error={error} />;
  const disabled = pending || uncertain;

  const open = (next: DialogState) => {
    setDialogError("");
    if (next?.kind === "config") setTotal(data.metrics ? String(data.metrics.total_asignado) : "");
    if (next?.kind === "suspender" || next?.kind === "baja") setMotivo("");
    setDialog(next);
  };

  /** Posts to a native JSON endpoint; reloads like the native page on success. */
  const post = async (url: string, body: URLSearchParams, success: string, failure: string, inDialog: boolean) => {
    if (disabled) return;
    setPending(true); setAlert(null); setDialogError("");
    try {
      const response = await sendNative(url, "POST", body);
      let result: { success?: boolean; message?: string } = {};
      try { result = await response.json(); } catch { result = {}; }
      if (!response.ok || result.success === false) throw new Error(result.message || failure);
      setDialog(null);
      setAlert({ kind: "success", text: success });
      window.setTimeout(() => window.location.reload(), 700);
    } catch (cause) {
      // A transport failure after dispatch may have been committed: never retry.
      if (cause instanceof TypeError) {
        setUncertain(true);
        setAlert({ kind: "danger", text: "No se pudo confirmar el resultado. Recargue la página antes de volver a operar." });
        setDialog(null);
      } else {
        const text = cause instanceof Error ? cause.message : failure;
        if (inDialog) setDialogError(text); else setAlert({ kind: "danger", text });
      }
    } finally { setPending(false); }
  };

  const submitConfig = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (total.trim() === "" || !/^\d+$/.test(total.trim())) {
      setDialogError("Ingresá un valor de cupo válido (entero ≥ 0).");
      return;
    }
    void post(data.urls.config, new URLSearchParams({ accion: "config", total_asignado: total.trim() }),
      "Cupo actualizado correctamente.", "No se pudo guardar el cupo.", true);
  };

  const submitMotivo = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (dialog?.kind !== "suspender" && dialog?.kind !== "baja") return;
    if (!motivo.trim()) { setDialogError("Este campo es obligatorio."); return; }
    void post(dialog.url, new URLSearchParams({ motivo }), SUCCESS[dialog.kind], FAILURE[dialog.kind], true);
  };

  const onAction = (row: Legajo, action: Action) => {
    if (action.kind === "reactivar") {
      if (!window.confirm("¿Reactivar al titular suspendido?")) return;
      void post(action.url, new URLSearchParams(), SUCCESS.reactivar, FAILURE.reactivar, false);
      return;
    }
    open({ kind: action.kind, row, url: action.url });
  };

  const motivoField = dialog?.kind === "suspender" ? data.forms.suspender : data.forms.baja;
  const dialogAlert = dialogError ? <MuiAlert severity="error" role="alert" sx={{ mb: 2 }}>{dialogError}</MuiAlert> : null;
  const confirmLabel = pending ? "Enviando…" : "Confirmar";

  return <Box>
    <Breadcrumbs aria-label="Ruta de navegación" sx={{ mb: 1 }}>
      <Link href={internal(data.urls.dashboard)}>Cupos</Link>
      <Typography color="text.primary" aria-current="page">{data.provincia.nombre}</Typography>
    </Breadcrumbs>
    <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, justifyContent: "space-between", alignItems: "center", mb: 2 }}>
      <Typography variant="h5" component="h1">{data.provincia.nombre}</Typography>
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, alignItems: "center" }}>
        <Button variant="outlined" color="inherit" size="small" href={internal(data.urls.dashboard)}>← Volver</Button>
        <Button type="button" variant="contained" size="small" onClick={() => open({ kind: "config" })} disabled={disabled}>Configurar cupo</Button>
        <Button type="button" variant="outlined" size="small" onClick={() => open({ kind: "historico" })}>Historico</Button>
        <Button variant="outlined" color="success" size="small" href={internal(data.urls.pagos)}>Ver expedientes de pago</Button>
        <form action={internal(data.urls.crear_pago)} method="post">
          <input type="hidden" name="csrfmiddlewaretoken" value={data.csrf_token} />
          <Button type="submit" variant="contained" color="success" size="small" disabled={disabled}>Generar expediente de pago</Button>
        </form>
      </Stack>
    </Stack>
    <DjangoMessages messages={data.messages} />
    {data.metrics ? <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 1.5, mb: 2 }}>
      {([["Total asignado", data.metrics.total_asignado], ["Usados", data.metrics.usados], ["Disponibles", data.metrics.disponibles], ["Fuera de cupo", data.metrics.fuera]] as const).map(([label, value]) => (
        <Paper key={label} variant="outlined" sx={{ p: 1.5 }}>
          <Typography variant="body2" color="text.secondary">{label}</Typography>
          <Typography variant="h5" component="div" sx={{ fontWeight: 600 }}>{value}</Typography>
        </Paper>
      ))}
    </Box> : <MuiAlert severity="warning" sx={{ mb: 2 }}
      action={<Button type="button" size="small" color="inherit" variant="outlined" onClick={() => open({ kind: "config" })} disabled={disabled}>Configurar ahora</Button>}>
      La provincia no tiene cupo configurado.
    </MuiAlert>}
    <div aria-live="polite">{alert && <MuiAlert severity={SEVERITY[alert.kind]} role={alert.kind === "danger" ? "alert" : "status"}>{alert.text}</MuiAlert>}</div>
    <CupoTable title="Cupos ocupados (titulares activos)" filterLabel="Filtrar cupos ocupados" rows={data.ocupados}
      empty="No hay titulares ocupando cupo." config={{ revision: true, resultado: true, activo: true, actions: true }} disabled={disabled} onAction={onAction} />
    <CupoTable title="Suspendidos (cupo ocupado, no activos)" filterLabel="Filtrar suspendidos" rows={data.suspendidos}
      empty="No hay suspendidos." config={{ activo: true, actions: true }} disabled={disabled} onAction={onAction} />
    <CupoTable title="Lista de espera (Fuera de cupo)" filterLabel="Filtrar lista de espera" rows={data.lista_espera}
      empty="Sin lista de espera." config={{}} disabled={disabled} onAction={onAction} />

    {dialog?.kind === "config" && <Modal title={`Configurar cupo para ${data.provincia.nombre}`} onClose={() => setDialog(null)} onSubmit={submitConfig}
      footer={<><Button type="button" onClick={() => setDialog(null)}>Cancelar</Button><Button type="submit" variant="contained" disabled={disabled}>{pending ? "Guardando…" : "Guardar"}</Button></>}>
      {dialogAlert}
      <TextField id="cc-total-asignado" name="total_asignado" label="Total asignado" type="number" placeholder="Ej.: 500" fullWidth autoFocus
        value={total} onChange={(event) => setTotal(event.target.value)}
        slotProps={{ htmlInput: { min: 0, step: 1, required: true }, inputLabel: { shrink: true } }} />
    </Modal>}
    {dialog?.kind === "historico" && <Historico data={data} onClose={() => setDialog(null)} />}
    {(dialog?.kind === "suspender" || dialog?.kind === "baja") && <Modal
      title={dialog.kind === "suspender" ? "Suspender titular" : "Dar de baja titular"} onClose={() => setDialog(null)} onSubmit={submitMotivo}
      footer={<><Button type="button" onClick={() => setDialog(null)}>Cancelar</Button>
        <Button type="submit" variant="contained" color={dialog.kind === "suspender" ? "warning" : "error"} disabled={disabled}>{confirmLabel}</Button></>}>
      {dialogAlert}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{dialog.row.apellido}, {dialog.row.nombre} — CUIL {dialog.row.documento}</Typography>
      <TextField id="cc-motivo" name={motivoField.name} label={motivoField.label} multiline rows={2} fullWidth autoFocus
        value={motivo} onChange={(event) => setMotivo(event.target.value)}
        slotProps={{ htmlInput: { required: motivoField.required }, inputLabel: { shrink: true } }} />
    </Modal>}
  </Box>;
}
