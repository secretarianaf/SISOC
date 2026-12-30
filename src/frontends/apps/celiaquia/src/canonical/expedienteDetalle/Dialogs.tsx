import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Box, Button, Checkbox, FormControl, FormControlLabel, FormLabel, Link, Radio, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { ErrorText, Modal, getNative, postNative, formatDate, type NativeResult } from "./native";
import { SearchableSelect } from "./SearchableSelect";
import { AutoGrid, Field, NoticeAlert } from "./ui";
import type { Catalogos, Detalle, Legajo, Notice } from "./types";

/** Runs a native mutation; resolves true when it succeeded and the page reloaded. */
export type Run = (task: () => Promise<NativeResult | void>, success?: (result: NativeResult) => string | Notice) => Promise<boolean>;
type Common = { onClose: () => void; run: Run; pending: boolean; error: string };

const srOnly = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" } as const;

const MENSAJE_SIN_MOTIVO = "Seleccioná al menos un motivo o completá la información complementaria.";

function Footer({ onClose, pending, label, form }: { onClose: () => void; pending: boolean; label: string; form: string }) {
  return <><Button type="button" onClick={onClose}>Cancelar</Button><Button type="submit" variant="contained" form={form} disabled={pending}>{pending ? "Enviando…" : label}</Button></>;
}

type Motivo = { id: string | number; etiqueta: string; pendiente: boolean };

/** Rechazar / Subsanar: motives come from the native preview endpoint, only ids travel back. */
export function MotivoDialog({ kind, legajo, complementaria, onClose, run, pending, error }: Common & { kind: "RECHAZAR" | "SUBSANAR"; legajo: Legajo; complementaria: Detalle["complementaria"] }) {
  const [motivos, setMotivos] = useState<Motivo[] | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [localError, setLocalError] = useState("");
  useEffect(() => {
    if (!legajo.actions.motivo_preview) return;
    getNative(legajo.actions.motivo_preview)
      .then((data) => setMotivos(data.tiene_observaciones ? (data.opciones as Motivo[]) : []))
      .catch(() => setPreviewError("No se pudo cargar la previsualización."));
  }, [legajo.actions.motivo_preview]);
  const subsanar = kind === "SUBSANAR";
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const texto = String(form.get("texto_libre") ?? "").trim();
    if (!form.getAll("observaciones_ids").length && !texto) return setLocalError(MENSAJE_SIN_MOTIVO);
    const archivos = form.getAll("documentacion_complementaria").filter((file) => file instanceof File && file.size > 0) as File[];
    if (archivos.length > complementaria.max_archivos) return setLocalError(`Podés adjuntar hasta ${complementaria.max_archivos} archivos.`);
    if (archivos.some((file) => file.size > complementaria.max_mb * 1024 * 1024)) return setLocalError(`Cada archivo puede pesar hasta ${complementaria.max_mb} MB.`);
    setLocalError("");
    const body = new FormData();
    body.append("accion", kind);
    body.append("texto_libre", texto);
    form.getAll("observaciones_ids").forEach((id) => body.append("observaciones_ids", String(id)));
    archivos.forEach((file) => body.append("documentacion_complementaria", file));
    void run(() => postNative(legajo.actions.revisar!, body), () => `Legajo ${subsanar ? "enviado a subsanar" : "rechazado"}.`);
  };
  const formId = `motivo-${kind}`;
  return <Modal title={subsanar ? "Solicitud de subsanación" : "Motivo del Rechazo"} onClose={onClose} footer={<Footer onClose={onClose} pending={pending} label="Confirmar" form={formId} />}>
    <form id={formId} onSubmit={submit}>
      <FormControl component="fieldset" fullWidth sx={{ mb: 1 }}><FormLabel component="legend">{subsanar ? "Motivos a subsanar" : "Motivos del rechazo"}</FormLabel>
        {previewError ? <p>{previewError}</p> : motivos === null ? <p role="status">Cargando…</p> : motivos.length === 0 ? <p>El legajo no tiene comentarios técnicos con observaciones. Para continuar, completá la información complementaria.</p>
          : motivos.map((motivo) => <FormControlLabel key={motivo.id} control={<Checkbox name="observaciones_ids" value={motivo.id} defaultChecked={motivo.pendiente} />} label={<>{motivo.etiqueta}{!motivo.pendiente && <Typography variant="caption" color="text.secondary"> (ya comunicada en una instancia anterior)</Typography>}</>} />)}
        <Typography variant="caption" color="text.secondary">Elegí las observaciones de Comentarios Técnicos que corresponden a esta instancia. Las que no elijas quedan en el historial y no se le vuelven a pedir a la provincia.</Typography>
      </FormControl>
      <Field label="Información complementaria (opcional)" name="texto_libre" multiline minRows={3} placeholder="Agregá algo puntual que no esté en las observaciones…" />
      {subsanar && <Field label="Documentación complementaria (opcional)" type="file" name="documentacion_complementaria" htmlInput={{ accept: complementaria.accept, multiple: true }}
        helperText={`Hasta ${complementaria.max_archivos} archivos PDF, JPG o PNG de ${complementaria.max_mb} MB cada uno. Se adjunta a la solicitud completa y la provincia va a poder consultarla.`} />}
      <Typography variant="caption" component="p" color="text.secondary">El legajo quedará en estado <strong>{subsanar ? "SUBSANAR" : "RECHAZADO"}</strong>{subsanar ? " y la provincia podrá actualizar los archivos." : " y la provincia verá los motivos elegidos."}</Typography>
      <ErrorText error={localError || error} />
    </form>
  </Modal>;
}

export function CorregirDialog({ legajo, ...common }: Common & { legajo: Legajo }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = new FormData();
    body.append("nuevo_estado", String(form.get("nuevo_estado")));
    const motivo = String(form.get("motivo") ?? "").trim();
    if (motivo) body.append("motivo", motivo);
    void common.run(() => postNative(legajo.actions.corregir_evaluacion!, body), (r) => r.message ?? "Evaluación corregida.");
  };
  return <Modal title="Corregir evaluación técnica" onClose={common.onClose} footer={<Footer onClose={common.onClose} pending={common.pending} label="Confirmar corrección" form="form-corregir" />}>
    <form id="form-corregir" onSubmit={submit}>
      <p>Estado actual: <strong>{legajo.revision_tecnico}</strong></p>
      <Field select label="Seleccione acción *" name="nuevo_estado" required defaultValue=""><option value="">Seleccionar...</option><option value="APROBADO">Validar</option><option value="RECHAZADO">Rechazar</option><option value="SUBSANADO">Marcar como subsanado</option></Field>
      <Field label="Motivo de la corrección (opcional)" name="motivo" multiline minRows={2} htmlInput={{ maxLength: 500 }} />
      <Typography variant="caption" color="text.secondary">La corrección quedará registrada en el historial del legajo.</Typography>
      <ErrorText error={common.error} />
    </form>
  </Modal>;
}

const SLOT: Record<string, string> = { archivo1: "1", archivo2: "2", archivo3: "3" };

export function ArchivoDialog({ legajo, campo, ...common }: Common & { legajo: Legajo; campo: string }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    body.append("slot", SLOT[String(body.get("campo"))]);
    void common.run(() => postNative(legajo.actions.subir_archivo!, body), (r) => r.message ?? "Archivo guardado correctamente.");
  };
  return <Modal title="Subir/Editar archivo del legajo" onClose={common.onClose} footer={<Footer onClose={common.onClose} pending={common.pending} label="Guardar" form="form-archivo" />}>
    <form id="form-archivo" onSubmit={submit}>
      <Field select label="Seleccionar archivo a actualizar" name="campo" required defaultValue={campo}>{legajo.archivos.map((archivo) => <option key={archivo.campo} value={archivo.campo}>{archivo.label}</option>)}</Field>
      <Field label="PDF o imagen" type="file" name="archivo" required htmlInput={{ accept: ".pdf,.jpg,.jpeg,.png" }} />
      <ErrorText error={common.error} />
    </form>
  </Modal>;
}

export function RespuestaSubsanacionDialog({ legajo, ...common }: Common & { legajo: Legajo }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    if (!body.get("observacion_id")) body.delete("observacion_id");
    if (!String(body.get("descripcion") ?? "").trim()) body.delete("descripcion");
    void common.run(() => postNative(legajo.actions.responder_subsanacion!, body), (r) => r.message ?? "Archivos de subsanación cargados.");
  };
  return <Modal title="Responder subsanación" onClose={common.onClose} footer={<Footer onClose={common.onClose} pending={common.pending} label="Subir archivos" form="form-resp-subs" />}>
    <form id="form-resp-subs" onSubmit={submit}>
      <Field select label="Observación que corrige (opcional)" name="observacion_id" defaultValue=""><option value="">General (toda la subsanación)</option>{legajo.subsanacion_activa?.observaciones_opciones.map((obs) => <option key={obs.id} value={obs.id}>{obs.label}</option>)}</Field>
      <Field label="Archivos corregidos *" type="file" name="archivos" required htmlInput={{ multiple: true }} helperText="Podés seleccionar varios archivos. La documentación original del legajo se conserva." />
      <Field label="Descripción (opcional)" type="text" name="descripcion" htmlInput={{ maxLength: 255 }} placeholder="Ej: DNI frente corregido y nueva biopsia" />
      <ErrorText error={common.error} />
    </form>
  </Modal>;
}

export function RespuestaRenaperDialog({ legajo, ...common }: Common & { legajo: Legajo }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    void common.run(() => postNative(legajo.actions.responder_renaper!, body), (r) => r.message ?? "Respuesta enviada.");
  };
  return <Modal title="Respuesta a subsanación" onClose={common.onClose} footer={<Footer onClose={common.onClose} pending={common.pending} label="Enviar Respuesta" form="form-resp-renaper" />}>
    <form id="form-resp-renaper" onSubmit={submit}>
      <Field label="Comentario de respuesta" name="comentario" multiline minRows={3} required placeholder="Explique las correcciones realizadas..." defaultValue={legajo.renaper.comentario} />
      <Field label="Archivo de respuesta *" type="file" name="archivo" required htmlInput={{ accept: ".pdf,.jpg,.jpeg,.png" }} />
      <ErrorText error={common.error} />
    </form>
  </Modal>;
}

const RENAPER_FIELDS: [string, string][] = [
  ["documento", "DNI"], ["nombre", "Nombre"], ["apellido", "Apellido"], ["fecha_nacimiento", "Fecha Nacimiento"],
  ["sexo", "Sexo"], ["calle", "Calle"], ["altura", "Altura"], ["piso_departamento", "Piso/Depto"],
  ["ciudad", "Ciudad"], ["provincia", "Provincia"], ["codigo_postal", "Código Postal"],
];
const comparable = (value: unknown) => String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Read-only Renaper comparison; the native endpoint is a POST but changes nothing visible here. */
export function RenaperDialog({ legajo, onClose }: { legajo: Legajo; onClose: () => void }) {
  const [data, setData] = useState<NativeResult | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    postNative(legajo.actions.validar_renaper!, new FormData()).then(setData).catch((cause: Error) => setError(`Error validación Renaper: ${cause.message}`));
  }, [legajo.actions.validar_renaper]);
  const provincia = (data?.datos_provincia ?? {}) as Record<string, string>;
  const renaper = (data?.datos_renaper ?? {}) as Record<string, string>;
  const ejemplar = data?.datos_ejemplar as { emision?: string; ejemplar?: string; vencimiento?: string; vencido?: boolean | null } | undefined;
  const table = (title: string, values: Record<string, string>) => <section><Typography variant="subtitle1" component="h3" gutterBottom>{title}</Typography><TableContainer><Table size="small"><TableBody>
    {RENAPER_FIELDS.map(([key, label]) => {
      const match = comparable(provincia[key] || "-") === comparable(renaper[key] || "-");
      return <TableRow key={key} sx={(theme) => ({ bgcolor: alpha(match ? theme.palette.success.main : theme.palette.warning.main, 0.1) })}><TableCell component="th" scope="row">{label}</TableCell><TableCell>{values[key] || "-"}{!match && <Box component="span" sx={srOnly}> (no coincide)</Box>}</TableCell></TableRow>;
    })}</TableBody></Table></TableContainer></section>;
  const partes = ejemplar ? [ejemplar.emision && `emitido el ${ejemplar.emision}`, ejemplar.ejemplar && `ejemplar ${ejemplar.ejemplar}`, ejemplar.vencimiento && (ejemplar.vencido ? `vencido el ${ejemplar.vencimiento}` : `vence el ${ejemplar.vencimiento}`)].filter(Boolean) : [];
  return <Modal title="Validación Renaper" onClose={onClose} wide footer={<Button type="button" onClick={onClose}>Cerrar</Button>}>
    <ErrorText error={error} />
    {!data && !error && <p role="status">Consultando datos en Renaper...</p>}
    {data && <><Typography variant="h6" component="h3" gutterBottom>Comparación de datos: {legajo.nombre} {legajo.apellido}</Typography><AutoGrid min={280}>{table("Datos de la Provincia", provincia)}{table("Datos de Renaper", renaper)}</AutoGrid>
      {partes.length > 0 && <NoticeAlert tone={ejemplar?.vencido ? "warning" : "info"} role="status">DNI {partes.join(" · ")}. {ejemplar?.vencido ? "Los datos de arriba corresponden a este ejemplar, que ya está vencido." : "Los datos de arriba corresponden a este ejemplar."}</NoticeAlert>}</>}
  </Modal>;
}

export function CruceDialog({ url, ...common }: Common & { url: string }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const file = (event.currentTarget.elements.namedItem("excel_cuit") as HTMLInputElement).files?.[0];
    if (!file) return;
    const body = new FormData();
    body.append("archivo", file);
    void common.run(() => postNative(url, body), (r) => r.message ?? "Cruce procesado.");
  };
  return <Modal title="Subir Excel de Documentos (con encabezado)" onClose={common.onClose} footer={<Footer onClose={common.onClose} pending={common.pending} label="Ejecutar Cruce" form="form-cruce" />}>
    <form id="form-cruce" onSubmit={submit}>
      <Field label={<>Archivo Excel (.xlsx) con columna <code>documento</code></>} type="file" name="excel_cuit" required htmlInput={{ accept: ".xlsx,.xls,.csv" }} />
      <Typography variant="caption" color="text.secondary">Debe incluir encabezado; columna valida: <strong>documento</strong>.</Typography>
      <ErrorText error={common.error} />
    </form>
  </Modal>;
}

type LegajoForm = Record<string, string>;

export function EditarLegajoDialog({ legajo, catalogos, ...common }: Common & { legajo: Legajo; catalogos: Catalogos | null }) {
  const [values, setValues] = useState<LegajoForm | null>(null);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    getNative(legajo.actions.editar!).then((data) => {
      const raw = (data.legajo ?? {}) as Record<string, unknown>;
      setValues(Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, value == null ? "" : String(value)])));
    }).catch((cause: Error) => setLoadError(cause.message || "Error al cargar los datos del legajo."));
  }, [legajo.actions.editar]);
  const set = (key: string, value: string) => setValues((previous) => ({ ...previous!, [key]: value, ...(key === "municipio" ? { localidad: "" } : {}) }));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void common.run(() => postNative(legajo.actions.editar!, new FormData(event.currentTarget)), (r) => r.message ?? "Legajo actualizado.");
  };
  const field = (name: string, label: string, props: { required?: boolean; type?: string } = {}) => <Field name={name} label={label} type={props.type} required={props.required} value={values?.[name] ?? ""} onChange={(e) => set(name, e.target.value)} />;
  const select = (name: string, label: string, options: { id: number; label: string }[], required = true) => <Field select name={name} label={label} required={required} value={values?.[name] ?? ""} onChange={(e) => set(name, e.target.value)}><option value="">Seleccionar...</option>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</Field>;
  // Long lists use a search box like the select2 widgets of the native modal.
  const searchable = (name: string, label: string, options: { id: number; label: string }[]) => <SearchableSelect label={label} name={name} required placeholder="Seleccionar..." value={values?.[name] ?? ""} onChange={(value) => set(name, value)} options={options.map((o) => ({ value: String(o.id), label: o.label }))} />;
  const localidades = (catalogos?.localidades ?? []).filter((loc) => String(loc.municipio_id) === (values?.municipio ?? "")).map((loc) => ({ id: loc.id, label: `${loc.label} (${loc.municipio})` }));
  return <Modal title="Editar datos del legajo" wide onClose={common.onClose} footer={values ? <Footer onClose={common.onClose} pending={common.pending} label="Guardar cambios" form="form-editar-legajo" /> : undefined}>
    <ErrorText error={loadError} />
    {!values && !loadError && <p role="status">Cargando…</p>}
    {values && <Box component="form" id="form-editar-legajo" onSubmit={submit} sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", columnGap: 2, "& > [role=alert]": { gridColumn: "1 / -1" } }}>
      {field("apellido", "Apellido *", { required: true })}{field("nombre", "Nombre *", { required: true })}
      {field("documento", "CUIL *", { required: true })}{field("fecha_nacimiento", "Fecha de Nacimiento *", { required: true, type: "date" })}
      {select("sexo", "Sexo *", catalogos?.sexos ?? [])}{searchable("nacionalidad", "Nacionalidad *", catalogos?.nacionalidades ?? [])}
      {field("telefono", "Teléfono")}{field("email", "Email", { type: "email" })}
      {field("calle", "Calle")}{field("altura", "Altura")}{field("codigo_postal", "Código Postal")}
      {searchable("municipio", "Municipio *", catalogos?.municipios ?? [])}{searchable("localidad", "Localidad *", localidades)}
      <ErrorText error={common.error} />
    </Box>}
  </Modal>;
}

export function ComentarioDialog({ legajo, comentarios, ...common }: Common & { legajo: Legajo; comentarios: Detalle["comentarios"] }) {
  const [tipo, setTipo] = useState("");
  const [tiene, setTiene] = useState("");
  const [codigo, setCodigo] = useState("");
  const opciones = comentarios.catalogo[tipo] ?? [];
  const libre = tiene === "si" && Boolean(opciones.find((o) => o.codigo === codigo)?.libre);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void common.run(() => postNative(legajo.actions.agregar_comentario!, new FormData(event.currentTarget)), (r) => r.message ?? "Comentario agregado.");
  };
  return <Modal title="Agregar comentario técnico" onClose={common.onClose} footer={<Footer onClose={common.onClose} pending={common.pending} label="Guardar comentario" form="form-comentario" />}>
    <form id="form-comentario" onSubmit={submit}>
      <Field select label="Tipo de documento *" name="tipo_documento" required value={tipo} onChange={(e) => { setTipo(e.target.value); setCodigo(""); }}><option value="">Seleccioná un tipo…</option>{comentarios.tipos_documento.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Field>
      <Field select label="¿Tiene observaciones? *" name="tiene_observaciones" required value={tiene} onChange={(e) => setTiene(e.target.value)}><option value="">Seleccioná…</option><option value="si">Sí</option><option value="no">No</option></Field>
      {tiene === "si" && <FormControl component="fieldset" fullWidth sx={{ my: 1 }}><FormLabel component="legend">Observaciones *</FormLabel>
        {opciones.length === 0 ? <p>Seleccioná primero un tipo de documento.</p> : opciones.map((o) => <FormControlLabel key={o.codigo} control={<Radio name="observacion_codigo" value={o.codigo} required checked={codigo === o.codigo} onChange={() => setCodigo(o.codigo)} />} label={o.texto} />)}
      </FormControl>}
      {libre && <Field label="Redactá la observación *" name="observacion_libre" required multiline minRows={3} placeholder="Escribí la observación que se le va a comunicar a la provincia…" />}
      <ErrorText error={common.error} />
    </form>
  </Modal>;
}

export function historialHref(page: number) {
  const params = new URLSearchParams(window.location.search);
  params.set("historial_page", String(page));
  return `${window.location.pathname}?${params}`;
}

export function HistorialDialog({ historial, onClose, onNavigate }: { historial: Detalle["historial"]; onClose: () => void; onNavigate: (href: string) => void }) {
  const pages = Array.from({ length: historial.num_pages }, (_, i) => i + 1);
  const link = (page: number, label: ReactNode, aria?: string) => <Link href={historialHref(page)} aria-label={aria} aria-current={page === historial.page ? "page" : undefined} underline={page === historial.page ? "none" : "always"} sx={page === historial.page ? { fontWeight: 700 } : undefined} onClick={(event) => { event.preventDefault(); onNavigate(historialHref(page)); }}>{label}</Link>;
  return <Modal title="Historial de Estados" wide onClose={onClose} footer={<Button type="button" onClick={onClose}>Cerrar</Button>}>
    <TableContainer tabIndex={0} role="region" aria-label="Historial de estados"><Table size="small"><TableHead><TableRow><TableCell scope="col">Fecha</TableCell><TableCell scope="col">Estado Anterior</TableCell><TableCell scope="col">Estado Nuevo</TableCell><TableCell scope="col">Usuario</TableCell><TableCell scope="col">Observaciones</TableCell></TableRow></TableHead>
      <TableBody>{historial.items.length === 0 ? <TableRow><TableCell colSpan={5}>Sin cambios de estado</TableCell></TableRow> : historial.items.map((item) => <TableRow key={item.id}><TableCell>{formatDate(item.fecha, true)}</TableCell><TableCell>{item.estado_anterior}</TableCell><TableCell>{item.estado_nuevo}</TableCell><TableCell>{item.usuario ?? "-"}</TableCell><TableCell sx={{ whiteSpace: "pre-line" }}>{item.observaciones || "-"}</TableCell></TableRow>)}</TableBody></Table></TableContainer>
    {historial.num_pages > 1 && <Stack component="nav" aria-label="Páginas del historial" direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1, mt: 1.5 }}>
      {historial.page > 1 && link(historial.page - 1, "«", "Anterior")}
      {pages.map((page) => <span key={page}>{link(page, page)}</span>)}
      {historial.page < historial.num_pages && link(historial.page + 1, "»", "Siguiente")}
    </Stack>}
  </Modal>;
}

export function FamiliasDialog({ legajos, onClose }: { legajos: Legajo[]; onClose: () => void }) {
  return <Modal title="Estructura Familiar" wide onClose={onClose} footer={<Button type="button" onClick={onClose}>Cerrar</Button>}>
    <TableContainer tabIndex={0} role="region" aria-label="Estructura familiar"><Table size="small"><TableHead><TableRow><TableCell scope="col">Nombre</TableCell><TableCell scope="col">CUIL</TableCell><TableCell scope="col">Rol</TableCell><TableCell scope="col">Relación</TableCell><TableCell scope="col">Estado</TableCell></TableRow></TableHead>
      <TableBody>{legajos.map((leg) => <TableRow key={leg.id}><TableCell>{leg.nombre} {leg.apellido}</TableCell><TableCell>{leg.documento}</TableCell><TableCell>{leg.es_responsable ? "Responsable" : "Beneficiario"}</TableCell>
        <TableCell>{leg.es_responsable ? (leg.hijos_a_cargo.length ? `A cargo de: ${leg.hijos_a_cargo.map((h) => `${h.nombre} ${h.apellido}`).join(", ")}` : "Sin hijos a cargo") : leg.responsables.map((name) => `Responsable: ${name}`).join(" ")}</TableCell>
        <TableCell>{leg.estado}</TableCell></TableRow>)}</TableBody></Table></TableContainer>
  </Modal>;
}
