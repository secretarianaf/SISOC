import { useEffect, useRef, useState, type FormEvent } from "react";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Autocomplete from "@mui/material/Autocomplete";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import Grid from "@mui/material/Grid";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { ConfirmDialog, PageHeader, SnackbarProvider, useNotify } from "@sisoc/ui/ds";
import { client, csrfToken, integer, internal, navigation, record, text } from "../../cdfFrame";
import { lookups, type RelevamientoFormData } from "../../datacalleRelevamientoForm";
import { setFlash, takeFlash } from "./flash";
import { NON_FIELD, SECCIONES, contarErrores, type SeccionId } from "./planificarSecciones";
import { SectionAccordion } from "../SectionAccordion";

/** Planificar / Editar relevamiento on the Nuevo DS (#3060). Reuses the payload, lookups and POST of the legacy form. */
const SUBTITLE = "Situación de calle · el operativo le llega como tarea al equipo en SISOC Mobile";
const UNCERTAIN = "No se pudo confirmar el resultado. Verificá el estado antes de reintentar.";
const PAPEL_HELP = "Se releva en papel y los casos se cargan después en SISOC Mobile.";
const EQUIPO_HELP = "Solo personas con el rol DataCalle de la provincia. Si falta alguien, se da de alta en Usuarios.";
const MSG = {
  denominacion: "Escribí un nombre para el operativo",
  equipo: "Elegí al menos una persona para el equipo",
  dispositivo: "Elegí el dispositivo de alojamiento",
  area: "Escribí el área operativa",
};

type Choice = { value: string; label: string };
type Row = { id: number; nombre: string };
type Values = {
  denominacion: string; observaciones: string; fecha_inicio: string; fecha_fin: string; area_operativa: string;
  modalidad_papel: boolean; provincia: string; municipio: string; fase: string; dispositivo: string;
  localidades: string[]; equipo: string[];
};
type Cascade = "municipio" | "localidades" | "dispositivo" | "equipo";

const rowsValid = (v: unknown): v is Row[] => Array.isArray(v) && v.every((r) => record(r) && integer(r.id) && text(r.nombre));
const real = (choices: Choice[] | undefined) => (choices ?? []).filter((c) => c.value !== "");
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v !== "" ? [v] : []);
const dmy = (iso: string) => iso.split("-").reverse().join("/");
const plural = (n: number) => `Revisá ${n} ${n === 1 ? "campo" : "campos"}`;
const withOrigin = (url: string) => `${url}${url.includes("?") ? "&" : "?"}origen=datacalle`;

function Select({ name, label, required, value, options, onChange, error, helper, disabled }: {
  name: string; label: string; required?: boolean; value: string; options: Choice[]; onChange: (v: string) => void;
  error?: string; helper?: string; disabled?: boolean;
}) {
  return (
    <TextField select fullWidth id={`id_${name}`} label={label} required={required} value={options.some((o) => o.value === value) ? value : ""}
      disabled={disabled} error={!!error} helperText={error || helper || undefined} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
    </TextField>
  );
}

function Multi({ name, label, options, value, onChange, error, helper }: {
  name: string; label: string; options: Choice[]; value: string[]; onChange: (v: string[]) => void; error?: string; helper?: string;
}) {
  return (
    <Autocomplete multiple fullWidth id={`id_${name}`} options={options} value={options.filter((o) => value.includes(o.value))}
      getOptionLabel={(o) => o.label} isOptionEqualToValue={(a, b) => a.value === b.value} noOptionsText="Sin opciones"
      onChange={(_, next) => onChange(next.map((o) => o.value))}
      renderInput={(params) => <TextField {...params} label={label} error={!!error} helperText={error || helper || undefined} />} />
  );
}

function Formulario({ data, endpoint, edit }: { data: RelevamientoFormData; endpoint: string; edit: boolean }) {
  const notify = useNotify();
  const fields = new Map(data.fields.map((f) => [f.name, f]));
  const label = (name: string, fallback: string) => fields.get(name)?.label || fallback;
  const required = (name: string) => fields.get(name)?.required ?? false;
  const str = (name: string) => { const v = fields.get(name)?.value; return typeof v === "string" ? v : ""; };

  const [values, setValues] = useState<Values>(() => ({
    denominacion: str("denominacion"), observaciones: str("observaciones"), fecha_inicio: str("fecha_inicio"), fecha_fin: str("fecha_fin"),
    area_operativa: str("area_operativa"), modalidad_papel: fields.get("modalidad_papel")?.value === true, provincia: list(fields.get("provincia")?.value)[0] ?? "",
    municipio: list(fields.get("municipio")?.value)[0] ?? "", fase: list(fields.get("fase")?.value)[0] ?? "", dispositivo: list(fields.get("dispositivo")?.value)[0] ?? "",
    localidades: list(fields.get("localidades")?.value), equipo: list(fields.get("equipo")?.value),
  }));
  const [options, setOptions] = useState<Record<Cascade, Choice[]>>(() => ({
    municipio: real(fields.get("municipio")?.choices), localidades: real(fields.get("localidades")?.choices),
    dispositivo: real(fields.get("dispositivo")?.choices), equipo: real(fields.get("equipo")?.choices),
  }));
  const [errors, setErrors] = useState<Record<string, string>>(() => {
    const own = Object.fromEntries(Object.entries(data.errors).map(([k, v]) => [k, v.map((e) => e.message).join(" ")]));
    return data.non_field_errors.length ? { ...own, [NON_FIELD]: data.non_field_errors.join(" ") } : own;
  });
  const [submitCount, setSubmitCount] = useState(0);
  const [state, setState] = useState<"idle" | "sending" | "uncertain">("idle");
  const [altaOpen, setAltaOpen] = useState(false);
  const [pendingProvincia, setPendingProvincia] = useState<string | null>(null);
  const latest = useRef<Record<string, number>>({});

  // Snackbars on mount: a flash from the previous screen, else the server messages; plus the device just created.
  useEffect(() => {
    const flash = takeFlash();
    if (flash) notify(flash.message, { severity: flash.severity });
    else data.messages.forEach((m) => notify(m.message, { severity: m.level === "warning" ? "info" : m.level }));
    const params = new URLSearchParams(window.location.search);
    const creado = params.get("dispositivo_creado");
    if (creado !== null) {
      notify(`Dispositivo ${creado} creado. Volvé a cargar la planificación para elegirlo.`, { severity: "success" });
      params.delete("dispositivo_creado");
      const qs = params.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
    }
  }, [data.messages, notify]);

  const fase = values.fase;
  const publico = fase === "espacio_publico";
  const alojamiento = fase === "dispositivo_alojamiento";
  const provinciaField = fields.get("provincia");
  const provincias = real(provinciaField?.choices);
  const provinciaNombre = (id: string) => provincias.find((p) => p.value === id)?.label ?? "";

  const clearError = (...names: string[]) => setErrors((e) => (names.some((n) => n in e) ? Object.fromEntries(Object.entries(e).filter(([k]) => !names.includes(k))) : e));
  const set = <K extends keyof Values>(name: K, value: Values[K]) => { setValues((v) => ({ ...v, [name]: value })); clearError(name); };

  async function cargar(url: string, param: string, value: string, name: Cascade) {
    const ticket = (latest.current[name] = (latest.current[name] ?? 0) + 1);
    if (!value) { setOptions((o) => ({ ...o, [name]: [] })); return; }
    let rows: Choice[] = [];
    try {
      const body = await lookups.load(`${url}?${new URLSearchParams({ [param]: value })}`);
      rows = rowsValid(body) ? body.map((r) => ({ value: String(r.id), label: r.nombre })) : [];
    } catch {
      rows = [];
    }
    if (latest.current[name] === ticket) setOptions((o) => ({ ...o, [name]: rows }));
  }

  function aplicarProvincia(id: string) {
    // The device list also depends on the province, so it is cleared with the municipio, localidades and equipo.
    setValues((v) => ({ ...v, provincia: id, municipio: "", localidades: [], equipo: [], dispositivo: "" }));
    clearError("provincia", "municipio", "localidades", "equipo", "dispositivo");
    setOptions({ municipio: [], localidades: [], dispositivo: [], equipo: [] });
    void cargar(data.urls.municipios, "provincia_id", id, "municipio");
    void cargar(data.urls.dispositivos, "provincia_id", id, "dispositivo");
    void cargar(data.urls.relevadores, "provincia_id", id, "equipo");
  }
  function onProvincia(id: string) {
    if (id === values.provincia) return;
    if (values.municipio || values.localidades.length || values.equipo.length || values.dispositivo) setPendingProvincia(id);
    else aplicarProvincia(id);
  }
  function onMunicipio(id: string) {
    setValues((v) => ({ ...v, municipio: id, localidades: [] }));
    clearError("municipio", "localidades");
    setOptions((o) => ({ ...o, localidades: [] }));
    void cargar(data.urls.localidades, "municipio_id", id, "localidades");
  }
  function onFase(id: string) {
    // Switching the phase drops the data of the other one.
    setValues((v) => ({ ...v, fase: id, ...(id !== "espacio_publico" ? { area_operativa: "" } : {}), ...(id !== "dispositivo_alojamiento" ? { dispositivo: "" } : {}) }));
    clearError("fase", "area_operativa", "dispositivo");
  }

  function validar(): Record<string, string> {
    const found: Record<string, string> = {};
    if (!values.denominacion.trim()) found.denominacion = MSG.denominacion;
    if (values.fecha_inicio && values.fecha_fin && values.fecha_fin < values.fecha_inicio) {
      found.fecha_fin = `Tiene que ser igual o posterior a la fecha de inicio (${dmy(values.fecha_inicio)})`;
    }
    if (values.equipo.length === 0) found.equipo = MSG.equipo;
    if (alojamiento && !values.dispositivo) found.dispositivo = MSG.dispositivo;
    if (publico && !values.area_operativa.trim()) found.area_operativa = MSG.area;
    return found;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== "idle") return;
    setSubmitCount((n) => n + 1);
    const found = validar();
    setErrors(found);
    if (Object.keys(found).length) return;
    const body = new FormData();
    body.append("csrfmiddlewaretoken", csrfToken());
    (["denominacion", "provincia", "municipio", "fase", "area_operativa", "dispositivo", "fecha_inicio", "fecha_fin", "observaciones"] as const)
      .forEach((k) => body.append(k, values[k]));
    if (values.modalidad_papel) body.append("modalidad_papel", "on");
    values.localidades.forEach((v) => body.append("localidades", v));
    values.equipo.forEach((v) => body.append("equipo", v));
    setState("sending");
    try {
      const { data: reply, status } = await client.post(endpoint, body, { validateStatus: (s: number) => s === 200 || s === 201 || s === 400 });
      if ((status === 200 || status === 201) && record(reply) && internal(reply.url)) {
        setFlash({
          severity: "success",
          message: edit ? "Cambios guardados: el equipo los ve en SISOC Mobile" : `Relevamiento ${values.denominacion.trim()} planificado: el equipo ya lo ve en SISOC Mobile`,
        });
        navigation.assign(reply.url);
        return;
      }
      if (status === 400 && record(reply) && record(reply.errors)) {
        const server: Record<string, string> = {};
        for (const [field, list] of Object.entries(reply.errors)) {
          if (Array.isArray(list)) server[field] = list.map((e) => (record(e) && text(e.message) ? e.message : "")).filter(Boolean).join(" ") || "Revisá este campo";
        }
        const nonField = Array.isArray(reply.non_field_errors) ? reply.non_field_errors.filter(text) : [];
        if (nonField.length) server[NON_FIELD] = nonField.join(" ");
        if (Object.keys(server).length) { setErrors(server); setSubmitCount((n) => n + 1); setState("idle"); return; }
      }
      setState("uncertain");
    } catch {
      setState("uncertain");
    }
  }

  const counts = contarErrores(errors);
  const total = Object.keys(errors).length;
  const withErrors = SECCIONES.filter((s) => counts[s.id] > 0).map((s) => s.titulo);
  const section = (id: SeccionId) => ({ errorCount: counts[id], submitCount, headingComponent: "h2" as const, id: `planificar-${id}` });
  const text2 = (name: "denominacion" | "area_operativa" | "fecha_inicio" | "fecha_fin", fallback: string, type = "text") => (
    <TextField fullWidth id={`id_${name}`} label={label(name, fallback)} required={required(name) || (name === "area_operativa" && publico)} type={type}
      value={values[name]} error={!!errors[name]} helperText={errors[name] || fields.get(name)?.help_text || undefined}
      slotProps={{ htmlInput: { maxLength: fields.get(name)?.attrs.maxlength ? Number(fields.get(name)?.attrs.maxlength) : undefined }, inputLabel: type === "date" ? { shrink: true } : undefined }}
      onChange={(e) => set(name, e.target.value)} />
  );

  return (
    <>
      <form noValidate onSubmit={submit}>
        <Stack spacing={2}>
          {state === "uncertain" && <Alert severity="warning">{UNCERTAIN}</Alert>}
          {total > 0 && (
            <Alert severity="error">
              <AlertTitle>{plural(total)}</AlertTitle>
              {withErrors.length > 0 && <>Hay errores en: {withErrors.join(", ")}.</>}
              {errors[NON_FIELD] && <div>{errors[NON_FIELD]}</div>}
            </Alert>
          )}
          <SectionAccordion title="Identificación" {...section("identificacion")}>
            <Stack spacing={2}>
              {text2("denominacion", "Denominación")}
              <FormControl error={!!errors.modalidad_papel}>
                <FormControlLabel label={label("modalidad_papel", "Formato en papel")}
                  control={<Checkbox checked={values.modalidad_papel} onChange={(e) => set("modalidad_papel", e.target.checked)} />} />
                <FormHelperText sx={{ mt: -0.5 }}>{errors.modalidad_papel || PAPEL_HELP}</FormHelperText>
              </FormControl>
              <TextField fullWidth multiline minRows={3} id="id_observaciones" label={label("observaciones", "Observaciones")} value={values.observaciones}
                error={!!errors.observaciones} helperText={errors.observaciones || undefined} onChange={(e) => set("observaciones", e.target.value)} />
            </Stack>
          </SectionAccordion>
          <SectionAccordion title="Dónde se releva" {...section("donde")}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 4 }}>
                {provinciaField?.disabled ? (
                  <TextField fullWidth disabled id="id_provincia" label={label("provincia", "Provincia")} value={provinciaNombre(values.provincia)}
                    helperText={provinciaField.help_text || undefined} />
                ) : (
                  <Select name="provincia" label={label("provincia", "Provincia")} required={required("provincia")} value={values.provincia} options={provincias}
                    onChange={onProvincia} error={errors.provincia} helper={provinciaField?.help_text} />
                )}
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <Select name="municipio" label={label("municipio", "Municipio")} value={values.municipio} options={options.municipio} onChange={onMunicipio} error={errors.municipio} />
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <Multi name="localidades" label={label("localidades", "Localidades")} options={options.localidades} value={values.localidades}
                  onChange={(v) => set("localidades", v)} error={errors.localidades} />
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <Select name="fase" label={label("fase", "Fase")} required={required("fase")} value={values.fase} options={real(fields.get("fase")?.choices)}
                  onChange={onFase} error={errors.fase} />
              </Grid>
              {publico && <Grid size={{ xs: 12, md: 8 }}>{text2("area_operativa", "Área operativa")}</Grid>}
              {alojamiento && (
                <Grid size={{ xs: 12, md: 8 }}>
                  <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
                    <Select name="dispositivo" label={label("dispositivo", "Dispositivo")} required value={values.dispositivo} options={options.dispositivo}
                      onChange={(v) => set("dispositivo", v)} error={errors.dispositivo} />
                    {data.can_add_dispositivo && <Button variant="text" onClick={() => setAltaOpen(true)}>Dar de alta un dispositivo</Button>}
                  </Stack>
                </Grid>
              )}
            </Grid>
          </SectionAccordion>
          <SectionAccordion title="Cuándo" {...section("cuando")}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 6 }}>{text2("fecha_inicio", "Fecha de inicio", "date")}</Grid>
              <Grid size={{ xs: 12, md: 6 }}>{text2("fecha_fin", "Fecha de fin", "date")}</Grid>
            </Grid>
          </SectionAccordion>
          <SectionAccordion title="Equipo" {...section("equipo")}>
            <Multi name="equipo" label={label("equipo", "Equipo")} options={options.equipo} value={values.equipo} onChange={(v) => set("equipo", v)}
              error={errors.equipo} helper={EQUIPO_HELP} />
          </SectionAccordion>
          <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
            <Button variant="text" href={data.urls.cancel}>Cancelar</Button>
            <Button type="submit" variant="contained" disabled={state !== "idle"}>{edit ? "Guardar cambios" : "Planificar relevamiento"}</Button>
          </Stack>
        </Stack>
      </form>
      <ConfirmDialog open={altaOpen} title="¿Salir de Planificar relevamiento?" confirmLabel="Salir y dar de alta"
        body="Para dar de alta un dispositivo tenés que salir de la planificación, y lo que cargaste no se guarda. Al terminar el alta, volvés a Planificar relevamiento para cargarla de nuevo y elegir el dispositivo."
        onClose={() => setAltaOpen(false)} onConfirm={() => navigation.assign(withOrigin(data.urls.add_dispositivo))} />
      <ConfirmDialog open={pendingProvincia !== null} title={`¿Cambiar la provincia a ${provinciaNombre(pendingProvincia ?? "")}?`} confirmLabel="Cambiar provincia"
        body="Se borran el municipio, las localidades y el equipo que elegiste, porque dependen de la provincia. La denominación, la fase y las fechas se conservan."
        onClose={() => setPendingProvincia(null)}
        onConfirm={() => { if (pendingProvincia !== null) aplicarProvincia(pendingProvincia); setPendingProvincia(null); }} />
    </>
  );
}

export function PlanificarRelevamiento({ data, endpoint, edit }: { data: RelevamientoFormData; endpoint: string; edit: boolean }) {
  return (
    <SnackbarProvider>
      <PageHeader icon={<LocationOnIcon />} title={data.titulo} subtitle={SUBTITLE} />
      <Formulario data={data} endpoint={endpoint} edit={edit} />
    </SnackbarProvider>
  );
}
