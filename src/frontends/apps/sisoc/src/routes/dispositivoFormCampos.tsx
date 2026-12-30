/* eslint-disable react-refresh/only-export-components -- the field pieces, their validators and the form rules of the Dispositivos form live together. */
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormGroup from "@mui/material/FormGroup";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import InputAdornment from "@mui/material/InputAdornment";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import { FileField } from "@sisoc/ui/ds";
import { internal, record, text } from "./cdfFrame";

/**
 * Pieces of `dispositivos_form.html`: the crispy field (`as_crispy_field`), the check-box groups, the
 * document slots and the rules of `dispositivoFormModerno.js` that do not touch the DOM.
 */
export type Choice = { value: string; label: string };
export type FieldError = { message: string; code: string };
export type Campo = {
  name: string; label: string; required: boolean; help_text: string; attrs: Record<string, string>; errors: FieldError[];
  widget: string; value: string; choices?: Choice[];
};
export type Grupo = {
  name: string; label: string; required: boolean; help_text: string; errors: string[];
  options: { id: string; value: string; label: string; checked: boolean }[];
};
export type Archivo = { name: string; accept: string; saved: null | { full_name: string; label: string; url: string; pdf: boolean } };

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(text);
export const campoValid = (f: unknown): f is Campo => record(f) && ["name", "label", "help_text", "widget", "value"].every((k) => text(f[k])) &&
  typeof f.required === "boolean" && record(f.attrs) && Object.values(f.attrs).every(text) &&
  Array.isArray(f.errors) && f.errors.every((e) => record(e) && text(e.message) && text(e.code)) &&
  (f.choices === undefined || (Array.isArray(f.choices) && f.choices.every((c) => record(c) && text(c.value) && text(c.label))));
export const grupoValid = (g: unknown): g is Grupo => record(g) && ["name", "label", "help_text"].every((k) => text(g[k])) && typeof g.required === "boolean" &&
  strings(g.errors) && Array.isArray(g.options) && g.options.every((o) => record(o) && text(o.id) && text(o.value) && text(o.label) && typeof o.checked === "boolean");
export const archivoValid = (a: unknown): a is Archivo => record(a) && text(a.name) && text(a.accept) &&
  (a.saved === null || (record(a.saved) && text(a.saved.full_name) && text(a.saved.label) && internal(a.saved.url) && typeof a.saved.pdf === "boolean"));

/** The HTML attributes the server projects are lower case; React names them in camel case. */
const REACT_ATTR: Record<string, string> = { maxlength: "maxLength", minlength: "minLength", inputmode: "inputMode" };
const reactAttrs = (attrs: Record<string, string>) => Object.fromEntries(Object.entries(attrs).map(([k, v]) => [REACT_ATTR[k] ?? k, v]));

/** Server errors win over the help text, as the crispy field did. */
const mensaje = (errors: string[], help: string) => (errors.length > 0 ? errors.join(" ") : help || undefined);

/**
 * One outlined field of the server projection. The ids (`id_<name>`) and names are the native form's, so the
 * form posts exactly what the native page posts. Selects are native: the browser submits them and the "otro"
 * and geography rules read them like any `<select>`. `options`/`value`/`onChange` make a select controlled
 * (the geography lists). Forms are `noValidate`: `required` only draws the "*".
 */
export function Field({ f, errors, tooltip, options, value, onChange }: {
  f: Campo; errors: string[]; tooltip?: string; options?: Choice[]; value?: string; onChange?: (value: string) => void;
}) {
  const id = `id_${f.name}`;
  const common = {
    id, name: f.name, label: f.label, required: f.required, error: errors.length > 0, helperText: mensaje(errors, f.help_text), fullWidth: true,
  };
  if (f.widget === "select") {
    const choices = options ?? f.choices ?? [];
    const own = onChange ? { value: value ?? "", onChange: (e: { target: { value: string } }) => onChange(e.target.value) } : { defaultValue: f.value };
    return (
      <TextField {...common} {...own} select slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}>
        {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </TextField>
    );
  }
  const adorno = tooltip ? {
    endAdornment: (
      <InputAdornment position="end">
        <Tooltip title={tooltip}><Box component="span" tabIndex={0} aria-label={tooltip} sx={{ display: "inline-flex", color: "text.secondary" }}><InfoOutlinedIcon fontSize="small" /></Box></Tooltip>
      </InputAdornment>
    ),
  } : undefined;
  return (
    <TextField {...common} defaultValue={f.value} multiline={f.widget === "textarea"} minRows={f.widget === "textarea" ? 4 : undefined}
      type={f.widget === "textarea" ? undefined : f.widget} slotProps={{ htmlInput: reactAttrs(f.attrs), input: adorno, inputLabel: f.widget === "number" ? { shrink: true } : undefined }} />
  );
}

/** A `CheckboxSelectMultiple`: fieldset, legend and one check box per option. */
export function Multi({ g, errors }: { g: Grupo; errors: string[] }) {
  const id = `id_${g.name}`;
  const bad = errors.length > 0;
  return (
    <FormControl component="fieldset" id={`div_${id}`} error={bad} required={g.required} sx={{ alignItems: "flex-start" }}>
      <FormLabel component="legend" sx={{ color: "text.primary" }}>{g.label}</FormLabel>
      <FormGroup>
        {g.options.map((o) => (
          <FormControlLabel key={o.id} label={o.label} control={<Checkbox id={o.id} name={g.name} value={o.value} defaultChecked={o.checked} />} />
        ))}
      </FormGroup>
      {(bad || g.help_text) && <FormHelperText>{mensaje(errors, g.help_text)}</FormHelperText>}
    </FormControl>
  );
}

export const MAX_ARCHIVO = 10 * 1024 * 1024;

/**
 * One document slot: the saved file with its "Eliminar" check (`<name>-clear`) and the `FileField` that picks a
 * new one. The chosen `File` lives in the form state (the field clears its own input), which is also what keeps
 * it selected when the server rejects the save; the form appends it to the POST.
 */
export function DocSlot({ file, title, hidden, value, onChange, cleared, onClear }: {
  file: Archivo; title: string; hidden: boolean; value: File | null; onChange: (file: File | null) => void; cleared: boolean; onClear: (cleared: boolean) => void;
}) {
  return (
    <Box hidden={hidden} data-field={file.name}>
      <Stack spacing={1}>
        {file.saved && (
          <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Box>Guardado: <Link href={file.saved.url} target="_blank" rel="noopener noreferrer">{file.saved.label}</Link></Box>
            <FormControlLabel label="Eliminar" control={<Checkbox id={`${file.name}-clear_id`} name={`${file.name}-clear`} checked={cleared} onChange={(e) => onClear(e.target.checked)} />} />
          </Stack>
        )}
        <FileField label={title} accept={file.accept} maxSizeBytes={MAX_ARCHIVO} helperText="PDF, JPG o PNG — máx. 10 MB" value={value} onChange={onChange} />
      </Stack>
    </Box>
  );
}

// --- Conditional fields (`OTRO_MULTI_PAIRS`, `OTRO_SELECT_PAIRS`, `bindConditional`) ---------------------------

export const OTRO_MULTI: [string, string][] = [
  ["poblacion_destinataria", "poblacion_destinataria_otro"], ["modalidad_ingreso", "modalidad_ingreso_otro"],
  ["documentacion_ingreso", "documentacion_ingreso_otro"], ["requisitos_ingreso", "requisitos_ingreso_otro"],
  ["servicios_brindados", "servicios_brindados_otro"], ["tipos_actividades_formativas", "tipos_actividades_formativas_otro"],
  ["tipo_informacion_registrada", "tipo_informacion_registrada_otro"], ["infraestructura_disponible", "infraestructura_disponible_otro"],
  ["infraestructura_accesibilidad", "infraestructura_accesibilidad_otro"], ["articulaciones_institucionales", "articulaciones_institucionales_otro"],
];
export const OTRO_SELECT: [string, string, string][] = [
  ["tipo_gestion", "tipo_gestion_otra", "otra"], ["tipo_dispositivo", "tipo_dispositivo_otro", "otro"],
  ["tiempo_permanencia_promedio", "tiempo_permanencia_otro", "otro"], ["modo_registro", "modo_registro_otro", "otro"],
];
const SELECTS = [...OTRO_SELECT.map(([name]) => name), "ofrece_actividades_formativas", "registra_informacion_personas"];

/** What decides every wrapper: the value of six selects and the "otro" check of ten groups. */
export type Condicion = { selects: Record<string, string>; otro: Record<string, boolean> };

export function leerCondicion(form: HTMLFormElement): Condicion {
  const get = (name: string) => (form.elements.namedItem(name) as HTMLSelectElement | null)?.value ?? "";
  return {
    selects: Object.fromEntries(SELECTS.map((name) => [name, get(name)])),
    otro: Object.fromEntries(OTRO_MULTI.map(([lista]) => [lista, !!form.querySelector(`input[name="${lista}"][value="otro"]:checked`)])),
  };
}

/** The "otro" detail loses its text when its trigger stops showing it (`apply(true)`). */
export function limpiarOtro(target: HTMLElement, condicion: Condicion) {
  const pares: [string, string, boolean][] = [
    ...OTRO_MULTI.map(([lista, otro]) => [lista, otro, condicion.otro[lista]] as [string, string, boolean]),
    ...OTRO_SELECT.map(([select, otro, valor]) => [select, otro, condicion.selects[select] === valor] as [string, string, boolean]),
  ];
  for (const [disparador, otro, visible] of pares) {
    if (visible || (target as HTMLInputElement).name !== disparador) continue;
    const input = document.getElementById(`wrapper-${otro}`)?.querySelector<HTMLInputElement>("input[type='text'], input:not([type]), textarea");
    if (input) input.value = "";
  }
}

export const SOLO_NUMEROS = ["id_cuit_institucion", "id_responsable_dni", "id_telefono_prefijo", "id_telefono_numero"];
