import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { Alert, Box, Button, FormHelperText, FormLabel, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from "@mui/material";
import type { CanonicalParams } from "./screens";
import { CanonicalError, internal, loadProjection, sendNative } from "./transport";

/**
 * Canonical alta (`/celiaquia/expedientes/nuevo/`) and edición
 * (`/celiaquia/expedientes/<pk>/editar/`) of an Expediente. Django keeps the
 * native form, lookup and service: this screen reads the JSON projection of
 * the same URL and posts the multipart form back to it with
 * `Accept: application/json`.
 */

type TextField = { label: string; required: boolean; value: string; max_length?: number };
type ExcelField = { label: string; required: boolean; accept: string; max_bytes: number; current: { name: string; url: string } | null };
type Projection = {
  version: number; mode: "create" | "edit"; title: string; expediente: { id: number; numero: string } | null;
  fields: { numero_expediente: TextField; observaciones: TextField; excel_masivo: ExcelField };
  urls: { preview: string; plantilla: string; localidades: string; cancel: string };
  preview_max_limit: number; provincias: { id: number; nombre: string }[];
};
type Errors = Record<string, string[]>;
type Preview = { headers: string[]; rows: Record<string, unknown>[]; total_rows?: number; shown_rows?: number; preview_token?: string };
type Localidad = { provincia_id: number | null; provincia_nombre: string | null; municipio_id: number | null; municipio_nombre: string | null; localidad_id: number; localidad_nombre: string };
type Props = { params: CanonicalParams; navigate?: (url: string) => void };

const PREVIEW_LIMITS = ["10", "50", "100", "500"];

function fileProblem(file: File | null, field: ExcelField) {
  if (!file) return "";
  if (!file.name.toLowerCase().endsWith(".xlsx")) return "Solo se permiten archivos .xlsx.";
  if (file.size > field.max_bytes) return `El archivo supera el tamaño máximo de ${Math.round(field.max_bytes / (1024 * 1024))} MB.`;
  return "";
}

function describedBy(...ids: (string | false)[]) {
  const value = ids.filter(Boolean).join(" ");
  return value || undefined;
}

function FieldErrors({ id, messages }: { id: string; messages?: string[] }) {
  if (!messages?.length) return null;
  return <FormHelperText id={id} error component="p">{messages.join(" ")}</FormHelperText>;
}

function csvLocalidades(rows: Localidad[]) {
  const escape = (value: unknown) => {
    const text = String(value ?? "");
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const lines = rows.map((item) => [item.provincia_id, item.provincia_nombre, item.municipio_id, item.municipio_nombre, item.localidad_id, item.localidad_nombre].map(escape).join(","));
  return `\uFEFFProvincia ID,Provincia,Municipio ID,Municipio,Localidad ID,Localidad\n${lines.map((line) => `${line}\n`).join("")}`;
}

function LocalidadesPanel({ url, provincias, onClose }: { url: string; provincias: Projection["provincias"]; onClose: () => void }) {
  const [rows, setRows] = useState<Localidad[]>([]);
  const [provincia, setProvincia] = useState("");
  const [municipio, setMunicipio] = useState("");
  const [localidad, setLocalidad] = useState("");
  const [texto, setTexto] = useState("");
  const [message, setMessage] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (provincia) params.append("provincia", provincia);
    if (municipio) params.append("municipio", municipio);
    fetch(`${internal(url)}?${params}`, { credentials: "same-origin", headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`No se pudieron cargar las localidades (${response.status}).`);
        setRows(await response.json() as Localidad[]);
        setMessage("");
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setMessage(cause instanceof Error ? cause.message : "No se pudieron cargar las localidades."); });
    return () => controller.abort();
  }, [url, provincia, municipio]);
  const municipios = useMemo(() => [...new Map(rows.map((item) => [item.municipio_id, item.municipio_nombre])).entries()], [rows]);
  const visible = rows.filter((item) => {
    const query = texto.toLowerCase();
    return (!provincia || String(item.provincia_id) === provincia)
      && (!municipio || String(item.municipio_id) === municipio)
      && (!localidad || String(item.localidad_id) === localidad)
      && [`${item.provincia_id} - ${item.provincia_nombre}`, `${item.municipio_id} - ${item.municipio_nombre}`, `${item.localidad_id} - ${item.localidad_nombre}`].some((label) => label.toLowerCase().includes(query));
  });
  const download = () => {
    if (!rows.length) { setMessage("No hay datos para descargar"); return; }
    const link = document.createElement("a");
    const href = URL.createObjectURL(new Blob([csvLocalidades(rows)], { type: "text/csv;charset=utf-8;" }));
    link.href = href; link.download = "localidades.csv";
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(href);
  };
  const clear = () => { setProvincia(""); setMunicipio(""); setLocalidad(""); setTexto(""); };
  const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } };
  const provinciaId = useId();
  const municipioId = useId();
  const localidadId = useId();
  const textoId = useId();
  const nativeSelect = { select: { native: true }, inputLabel: { shrink: true } };
  return <Paper component="section" role="dialog" aria-labelledby="localidades-title" variant="outlined" sx={{ p: 2, mt: 2 }} onKeyDown={onKeyDown}>
    <Typography id="localidades-title" component="h2" variant="h6" ref={heading} tabIndex={-1} gutterBottom>Buscar Localidades</Typography>
    <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap", alignItems: "flex-end" }}>
      <TextField id={provinciaId} select size="small" label="Provincia" value={provincia} slotProps={nativeSelect} sx={{ minWidth: 160 }}
        onChange={(e) => { setProvincia(e.target.value); setMunicipio(""); setLocalidad(""); setTexto(""); }}>
        <option value="">Todas</option>{provincias.map((p) => <option key={p.id} value={p.id}>{`${p.id} - ${p.nombre}`}</option>)}
      </TextField>
      <TextField id={municipioId} select size="small" label="Municipio" value={municipio} slotProps={nativeSelect} sx={{ minWidth: 160 }}
        onChange={(e) => { setMunicipio(e.target.value); setLocalidad(""); }}>
        <option value="">Todos</option>{municipios.map(([id, nombre]) => <option key={String(id)} value={String(id)}>{`${id} - ${nombre}`}</option>)}
      </TextField>
      <TextField id={localidadId} select size="small" label="Localidad" value={localidad} slotProps={nativeSelect} sx={{ minWidth: 160 }}
        onChange={(e) => setLocalidad(e.target.value)}>
        <option value="">Todas</option>{rows.map((item) => <option key={item.localidad_id} value={item.localidad_id}>{`${item.localidad_id} - ${item.localidad_nombre}`}</option>)}
      </TextField>
      <TextField id={textoId} size="small" label="Buscar" type="text" value={texto} placeholder="Buscar..." onChange={(e) => setTexto(e.target.value)} />
      <Stack direction="row" spacing={1}>
        <Button type="button" variant="outlined" onClick={clear}>Limpiar</Button>
        <Button type="button" variant="outlined" onClick={download}>Descargar</Button>
      </Stack>
    </Stack>
    {message && <Alert severity="info" role="status" sx={{ mt: 1 }}>{message}</Alert>}
    <TableContainer role="region" aria-label="Localidades encontradas" tabIndex={0} sx={{ mt: 2 }}>
      <Table size="small"><TableHead><TableRow><TableCell component="th" scope="col">Provincia</TableCell><TableCell component="th" scope="col">Municipio</TableCell><TableCell component="th" scope="col">Localidad</TableCell></TableRow></TableHead>
        <TableBody>{visible.map((item) => <TableRow key={item.localidad_id}>
          <TableCell>{`${item.provincia_id} - ${item.provincia_nombre}`}</TableCell><TableCell>{`${item.municipio_id} - ${item.municipio_nombre}`}</TableCell><TableCell>{`${item.localidad_id} - ${item.localidad_nombre}`}</TableCell>
        </TableRow>)}</TableBody></Table>
    </TableContainer>
    <Button type="button" variant="outlined" onClick={onClose} sx={{ mt: 2 }}>Cerrar</Button>
  </Paper>;
}

function ExpedienteForm({ url, navigate }: { url: string; navigate: (url: string) => void }) {
  const [data, setData] = useState<Projection | null>(null);
  const [loadError, setLoadError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [limit, setLimit] = useState("all");
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [localidades, setLocalidades] = useState(false);
  const localidadesButton = useRef<HTMLButtonElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const selectedFile = useRef<File | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadProjection<Projection>(url, controller.signal).then((body) => {
      if (body.version !== 1 || !body.fields?.excel_masivo) throw new Error("La pantalla no es compatible con esta versión.");
      setData(body);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setLoadError(cause instanceof CanonicalError || cause instanceof Error ? cause.message : "No se pudo cargar la pantalla.");
    });
    return () => controller.abort();
  }, [url]);

  useEffect(() => { if (formError) summary.current?.focus(); }, [formError]);

  if (!data) return <Box><Typography component="h1" variant="h5" gutterBottom>Expediente</Typography>{loadError ? <Alert severity="error">{loadError}</Alert> : <Typography role="status">Cargando…</Typography>}</Box>;

  const { numero_expediente: numero, observaciones, excel_masivo: excel } = data.fields;
  const clientFileError = fileProblem(file, excel);
  const excelErrors = clientFileError ? [clientFileError] : errors.excel_masivo;
  const requiresPreview = data.mode === "create";
  const previewToken = preview?.preview_token;
  const disabled = pending || uncertain || (requiresPreview && !previewToken);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled || clientFileError) return;
    setPending(true); setErrors({}); setFormError("");
    try {
      const body = new FormData(event.currentTarget);
      // Send only a chosen file: an empty part must not replace the current Excel.
      body.delete("excel_masivo");
      if (file) body.append("excel_masivo", file);
      if (requiresPreview && previewToken) body.append("preview_token", previewToken);
      const response = await sendNative(url, "POST", body);
      const result = await response.json().catch(() => null) as { ok?: boolean; redirect?: string; errors?: Errors } | null;
      if (response.ok && result?.ok && result.redirect) { navigate(internal(result.redirect)); return; }
      if (response.status === 400 && result?.errors) {
        const { __all__: general = [], ...fields } = result.errors;
        setErrors(fields);
        setFormError(general.length ? general.join(" ") : "Revisá los campos marcados.");
      } else {
        setFormError(response.status === 403 ? "No tiene permiso para guardar este expediente." : `No se pudo guardar el expediente (${response.status}).`);
      }
      setPending(false);
    } catch (cause) {
      // The request may have been committed: never retry automatically.
      setUncertain(true); setPending(false);
      setFormError(cause instanceof TypeError ? "No se pudo confirmar el resultado. Revisá el listado de expedientes antes de volver a guardar." : "No se pudo guardar el expediente.");
    }
  };

  const runPreview = async () => {
    setPreviewError(""); setPreview(null);
    if (!file) { setPreviewError("Primero seleccioná un archivo Excel."); return; }
    if (clientFileError) return;
    const body = new FormData();
    body.append("excel_masivo", file);
    body.append("limit", limit);
    setPreviewing(true);
    try {
      const response = await sendNative(data.urls.preview, "POST", body);
      const result = await response.json().catch(() => null) as (Preview & { error?: string }) | null;
      if (!response.ok || !result || result.error) throw new Error(result?.error ?? `HTTP ${response.status}`);
      if (requiresPreview && !result.preview_token) throw new Error("No se pudo confirmar la vista previa.");
      if (selectedFile.current === file) setPreview(result);
    } catch (cause) {
      if (selectedFile.current === file) {
        setPreviewError(`Error al previsualizar: ${cause instanceof Error ? cause.message : "error inesperado"}`);
      }
    } finally { setPreviewing(false); }
  };

  const closeLocalidades = () => { setLocalidades(false); localidadesButton.current?.focus(); };

  return <Box>
    <Typography component="h1" variant="h5" gutterBottom>{data.title}</Typography>
    <Paper variant="outlined" sx={{ p: 2, maxWidth: "52rem" }}>
    <Box component="form" id="expediente-form" onSubmit={(event: FormEvent<HTMLFormElement>) => void submit(event)} noValidate aria-describedby={formError ? "expediente-form-error" : undefined}>
      <Stack spacing={2}>
      {formError && <Alert severity="error" id="expediente-form-error" role="alert" tabIndex={-1} ref={summary}>{formError}</Alert>}
      <Box>
        <TextField id="id_numero_expediente" name="numero_expediente" type="text" label={numero.label} fullWidth defaultValue={numero.value}
          error={Boolean(errors.numero_expediente)}
          slotProps={{ htmlInput: { maxLength: numero.max_length, required: numero.required, "aria-invalid": errors.numero_expediente ? true : undefined, "aria-describedby": describedBy(!!errors.numero_expediente && "numero-errors") } }} />
        <FieldErrors id="numero-errors" messages={errors.numero_expediente} />
      </Box>

      <Box>
        <TextField id="id_observaciones" name="observaciones" label={observaciones.label} multiline rows={3} fullWidth defaultValue={observaciones.value}
          error={Boolean(errors.observaciones)}
          slotProps={{ htmlInput: { required: observaciones.required, "aria-invalid": errors.observaciones ? true : undefined, "aria-describedby": describedBy(!!errors.observaciones && "observaciones-errors") } }} />
        <FieldErrors id="observaciones-errors" messages={errors.observaciones} />
      </Box>

      <Box>
      <FormLabel htmlFor="id_excel_masivo" error={Boolean(excelErrors?.length)} sx={{ display: "block", fontWeight: 600, mb: 0.5 }}>{excel.label}{excel.required && !excel.current ? " *" : ""}</FormLabel>
      {excel.current && <FormHelperText component="p">Actualmente: <a href={internal(excel.current.url)}>{excel.current.name}</a></FormHelperText>}
      <Box component="input" id="id_excel_masivo" name="excel_masivo" type="file" accept={excel.accept} required={excel.required && !excel.current}
        disabled={pending}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const next = e.target.files?.[0] ?? null;
          selectedFile.current = next;
          setFile(next);
          setPreview(null);
          setPreviewError("");
        }}
        aria-invalid={excelErrors?.length ? true : undefined}
        aria-describedby={describedBy("excel-help", requiresPreview && "preview-help", !!excelErrors?.length && "excel-errors")}
        sx={{ width: "100%", maxWidth: "100%", font: "inherit", color: "text.primary" }} />
      <FormHelperText id="excel-help" component="p">Solo archivos .xlsx de hasta {Math.round(excel.max_bytes / (1024 * 1024))} MB.{excel.current ? " Si no seleccionás otro, se conserva el archivo actual." : ""}</FormHelperText>
      {requiresPreview && <FormHelperText id="preview-help" component="p" role="status">
        {previewToken ? "Vista previa lista. Ya podés guardar." : "Previsualizá el Excel seleccionado antes de guardar."}
      </FormHelperText>}
      <FieldErrors id="excel-errors" messages={excelErrors} />
      {previewError && <FormHelperText error component="p" role="status">{previewError}</FormHelperText>}
      </Box>

      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
        <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap", alignItems: "center" }}>
          <Button type="button" variant="outlined" ref={localidadesButton} aria-expanded={localidades} aria-controls="localidades-panel" onClick={() => setLocalidades((open) => !open)}>Buscar localidades</Button>
          <TextField select size="small" label="Filas a previsualizar" value={limit} onChange={(e) => setLimit(e.target.value)} slotProps={{ select: { native: true } }} sx={{ minWidth: 190 }}>
            {PREVIEW_LIMITS.map((value) => <option key={value} value={value}>{value}</option>)}
            <option value={String(data.preview_max_limit)}>{data.preview_max_limit}</option>
            <option value="all">Todas</option>
          </TextField>
          <Button type="button" variant="outlined" onClick={() => void runPreview()} disabled={previewing || pending || Boolean(clientFileError)} aria-busy={previewing || undefined}>{previewing ? "Cargando…" : "Previsualizar Excel"}</Button>
        </Stack>
        <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap", alignItems: "center" }}>
          <Button variant="outlined" href={internal(data.urls.plantilla)}>Descargar plantilla</Button>
          <Button type="submit" variant="contained" disabled={disabled} aria-busy={pending || undefined}>{pending ? "Guardando…" : "Guardar"}</Button>
          <Button variant="outlined" href={internal(data.urls.cancel)}>Cancelar</Button>
        </Stack>
      </Stack>
      </Stack>
    </Box>
    </Paper>
    <div id="localidades-panel">{localidades && <LocalidadesPanel url={data.urls.localidades} provincias={data.provincias} onClose={closeLocalidades} />}</div>
    {preview && <Box component="section" aria-labelledby="preview-title" sx={{ mt: 2 }}>
      <Typography id="preview-title" component="h2" variant="h6" gutterBottom>Vista previa del Excel</Typography>
      {typeof preview.total_rows === "number" && <Typography>{`Mostrando ${preview.shown_rows ?? preview.rows.length} de ${preview.total_rows} filas.`}</Typography>}
      <TableContainer component={Paper} variant="outlined" role="region" aria-label="Tabla de vista previa" tabIndex={0}>
        <Table size="small" aria-labelledby="preview-title"><TableHead><TableRow>{preview.headers.map((header) => <TableCell component="th" key={header} scope="col">{header}</TableCell>)}</TableRow></TableHead>
          <TableBody>{preview.rows.map((row, index) => <TableRow key={index}>{preview.headers.map((header) => <TableCell key={header}>{String(row[header] ?? "")}</TableCell>)}</TableRow>)}</TableBody></Table>
      </TableContainer>
    </Box>}
  </Box>;
}

const defaultNavigate = (url: string) => window.location.assign(url);

export function ExpedienteNuevoScreen({ navigate = defaultNavigate }: Props) {
  return <ExpedienteForm url="/celiaquia/expedientes/nuevo/" navigate={navigate} />;
}

export function ExpedienteEditarScreen({ params, navigate = defaultNavigate }: Props) {
  const pk = /^\d+$/.test(params.pk ?? "") ? params.pk : "";
  if (!pk) return <Box><Alert severity="error">No se encontró el recurso solicitado.</Alert></Box>;
  return <ExpedienteForm url={`/celiaquia/expedientes/${pk}/editar/`} navigate={navigate} />;
}
