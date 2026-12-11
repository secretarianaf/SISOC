/* eslint-disable react-refresh/only-export-components -- route module: the validator and the navigation seam are exported for the tests. */
import { Fragment, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { sameOriginTarget } from "./cdiObservaciones";
import { Alerts, toasts, UNCERTAIN, type Message } from "./comedorColaboradores";
import { internal, record, renderMain, text, useMainResource, webClient } from "./MainFrame";
import { NativeToasts, resetAfterRejectedPost } from "./nativeParity";
import type { RouteDefinition } from "./types";

/**
 * CO03.02 comedor activities: `actividad_espacio_pwa_form.html` (create and edit). Data and POSTs go through
 * `/api/web/comedores/actividades-espacio/`, which runs the native views (scoped PNUD comedor,
 * `ActividadEspacioPWAWebForm`, the shared PWA service). A schedule group (checked days sharing one start and end
 * time) travels as the `schedule_grupo` / `schedule_dias_<key>` / `schedule_hora_*` fields the native form reads.
 * The look is the template's (Datos del Convenio sections, day chips, sticky actions); the category filter, the
 * "Nuevo horario" / "Quitar horario" buttons and the collapsible sections do what its scripts do. A confirmed
 * redirect is a full-page navigation.
 */
type Field = { label: string; required: boolean; value: string; errors: string[] };
type Group = { key: string; dias: string[]; hora_inicio: string; hora_fin: string; errors: Record<string, string> };
export type ActividadData = {
  comedor: { id: number; nombre: string; url: string };
  edit_mode: boolean;
  fields: {
    categoria: Field & { options: { value: string; label: string }[] };
    catalogo_actividad: Field;
    nombre_fantasia: Field & { max_length: number | null };
    cantidad_personas: Field & { min: string | null };
    vigencia_actividad_meses: Field & { min: string | null };
    responsable_actividad: Field & { max_length: number | null };
  };
  non_field_errors: string[];
  activity_options: { id: number; categoria: string; actividad: string }[];
  days: { id: number; nombre: string }[];
  schedule_groups: Group[];
  messages: Message[];
  urls: { comedor: string; volver: string };
};

const API = "web/comedores/actividades-espacio/comedor/";
// The form only reads group keys of this shape (`_CLAVE_GRUPO_RE`).
const GROUP_KEY = /^[A-Za-z0-9_-]{1,20}$/;
const fieldValid = (f: unknown): boolean => record(f) && text(f.label) && typeof f.required === "boolean" && text(f.value) && Array.isArray(f.errors) && f.errors.every(text);
const nullableText = (v: unknown) => v === null || text(v);
const nullableInt = (v: unknown) => v === null || Number.isSafeInteger(v);

export function dataValid(v: unknown): v is ActividadData {
  if (!record(v) || !record(v.comedor) || !record(v.fields) || !record(v.urls)) return false;
  const f = v.fields;
  return Number.isSafeInteger(v.comedor.id) && text(v.comedor.nombre) && internal(v.comedor.url) && typeof v.edit_mode === "boolean" &&
    fieldValid(f.categoria) && record(f.categoria) && Array.isArray(f.categoria.options) && f.categoria.options.every((o) => record(o) && text(o.value) && text(o.label)) &&
    fieldValid(f.catalogo_actividad) && fieldValid(f.vigencia_actividad_meses) && record(f.vigencia_actividad_meses) && nullableText(f.vigencia_actividad_meses.min) &&
    fieldValid(f.nombre_fantasia) && record(f.nombre_fantasia) && nullableInt(f.nombre_fantasia.max_length) &&
    fieldValid(f.cantidad_personas) && record(f.cantidad_personas) && nullableText(f.cantidad_personas.min) &&
    fieldValid(f.responsable_actividad) && record(f.responsable_actividad) && nullableInt(f.responsable_actividad.max_length) &&
    Array.isArray(v.non_field_errors) && v.non_field_errors.every(text) &&
    Array.isArray(v.activity_options) && v.activity_options.every((o) => record(o) && Number.isSafeInteger(o.id) && text(o.categoria) && text(o.actividad)) &&
    Array.isArray(v.days) && v.days.every((d) => record(d) && Number.isSafeInteger(d.id) && text(d.nombre)) &&
    Array.isArray(v.schedule_groups) && v.schedule_groups.length > 0 && v.schedule_groups.every((g) => record(g) && text(g.key) && GROUP_KEY.test(g.key) &&
      Array.isArray(g.dias) && g.dias.every(text) && text(g.hora_inicio) && text(g.hora_fin) && record(g.errors) && Object.values(g.errors).every(text)) &&
    Array.isArray(v.messages) && v.messages.every((m) => record(m) && text(m.message) && text(m.tags)) && internal(v.urls.comedor) && internal(v.urls.volver);
}

/** Replaceable in tests: the confirmed redirect is a full-page navigation, like the native 302. */
export const actividadesNavigation = { assign: (to: string) => window.location.assign(to) };

const ERROR_STATUSES = (s: number) => (s >= 200 && s < 300) || s === 400 || s === 403;
type GroupState = Group;

/** `_convenio_pnud_fila.html`: label (col-md-5) and the widget inside its `convenio-campo` box (col-md-7), then the errors. */
function FilaCampo({ id, label, errors, cantidad, children }: { id: string; label: ReactNode; errors: string[]; cantidad?: boolean; children: ReactNode }) {
  return (
    <div className="row mb-2 align-items-center">
      <label htmlFor={id} className="col-md-5 col-form-label">{label}</label>
      <div className="col-md-7">
        <div className={`convenio-campo${cantidad ? " convenio-campo--cantidad" : ""}`}>{children}</div>
        {errors.length > 0 && <div id={`${id}_error`}>{errors.map((e) => <div key={e} className="invalid-feedback d-block">{e}</div>)}</div>}
      </div>
    </div>
  );
}

/** Collapsible section card: the template's script toggles `show` / `collapsed` / `aria-expanded` on click and Enter or Space. */
function Seccion({ id, icono, titulo, subtitulo, children }: { id: string; icono: string; titulo: string; subtitulo: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setOpen((v) => !v); }
  };
  return (
    <div className="section-card" data-section={id}>
      <div className={`section-header active${open ? "" : " collapsed"}`} role="button" tabIndex={0} aria-expanded={open} aria-controls={`section-${id}`}
        onClick={() => setOpen((v) => !v)} onKeyDown={onKey}>
        <div className="section-header-left">
          <div className="section-icon"><i className={`fas ${icono}`} aria-hidden="true" /></div>
          <div className="section-title-group"><h3 className="section-title">{titulo}</h3><p className="section-subtitle">{subtitulo}</p></div>
        </div>
        <div className="section-status"><div className="collapse-indicator"><i className="fas fa-chevron-down" aria-hidden="true" /></div></div>
      </div>
      <div className={`section-body collapse${open ? " show" : ""}`} id={`section-${id}`}>{children}</div>
    </div>
  );
}

function ActividadForm({ data, endpoint, rejected }: { data: ActividadData; endpoint: string; rejected: (d: ActividadData) => void }) {
  const { fields } = data;
  const [categoria, setCategoria] = useState(fields.categoria.value);
  // The template script rebuilds the select from the server-rendered selection and keeps it only inside the category.
  const [catalogo, setCatalogo] = useState(() => (data.activity_options.some((o) => o.categoria === fields.categoria.value && String(o.id) === fields.catalogo_actividad.value) ? fields.catalogo_actividad.value : ""));
  const [nombre, setNombre] = useState(fields.nombre_fantasia.value);
  const [cantidad, setCantidad] = useState(fields.cantidad_personas.value);
  const [vigencia, setVigencia] = useState(fields.vigencia_actividad_meses.value);
  const [responsable, setResponsable] = useState(fields.responsable_actividad.value);
  const nextKey = useRef(0);
  const [groups, setGroups] = useState<GroupState[]>(() => data.schedule_groups);
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState("");
  const busy = useRef(false);
  const rowsRef = useRef<HTMLDivElement>(null);
  const options = data.activity_options.filter((o) => o.categoria === categoria);
  const patchGroup = (key: string, patch: Partial<GroupState>) => setGroups((all) => all.map((g) => (g.key === key ? { ...g, ...patch } : g)));
  const toggleDay = (key: string, day: string, on: boolean) =>
    setGroups((all) => all.map((g) => (g.key === key ? { ...g, dias: on ? [...g.dias, day] : g.dias.filter((d) => d !== day) } : g)));
  const aria = (errors: string[], id: string) => (errors.length ? { "aria-invalid": "true" as const, "aria-describedby": `${id}_error` } : {});
  const cls = (errors: string[], base: string) => `${base}${errors.length ? " is-invalid" : ""}`;
  // The template script: a fresh `n<k>` key that no existing group uses, then focus its first day.
  function addGroup() {
    const used = new Set(groups.map((g) => g.key));
    let key: string;
    do { nextKey.current += 1; key = `n${nextKey.current}`; } while (used.has(key));
    setGroups((all) => [...all, { key, dias: [], hora_inicio: "", hora_fin: "", errors: {} }]);
    setTimeout(() => rowsRef.current?.querySelector<HTMLInputElement>(`.schedule-row:last-child .dia-chip-input`)?.focus(), 0);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current || uncertain) return;
    busy.current = true; setPending(true);
    const body = new URLSearchParams();
    body.append("categoria", categoria);
    body.append("catalogo_actividad", catalogo);
    // Always sent, like the native form, so the user can clear them.
    body.append("nombre_fantasia", nombre);
    body.append("cantidad_personas", cantidad);
    body.append("vigencia_actividad_meses", vigencia);
    for (const g of groups) {
      body.append("schedule_grupo", g.key);
      for (const day of data.days) if (g.dias.includes(String(day.id))) body.append(`schedule_dias_${g.key}`, String(day.id));
    }
    for (const g of groups) body.append("schedule_hora_inicio", g.hora_inicio);
    for (const g of groups) body.append("schedule_hora_fin", g.hora_fin);
    body.append("responsable_actividad", responsable);
    let message = UNCERTAIN;
    try {
      const { data: response, status } = await webClient.post(endpoint, body, { validateStatus: ERROR_STATUSES });
      if (status === 400 && dataValid(response)) { rejected(response); resetAfterRejectedPost(); return; }
      const to = status < 300 && record(response) && response.ok === true ? sameOriginTarget(response.redirect) : null;
      if (to) { actividadesNavigation.assign(to); return; }
      if (status === 403 && record(response) && text(response.detail)) message = response.detail;
    } catch {
      // Network error or timeout after sending: the result is unknown.
    }
    busy.current = false; setPending(false); setUncertain(message);
  }
  const f = fields;
  return <>
    <link rel="stylesheet" href="/static/custom/css/comedorFormModerno.css" />
    <link rel="stylesheet" href="/static/custom/css/convenioPnud.css" />
    <link rel="stylesheet" href="/static/custom/css/actividadEspacioPwa.css" />
    <div className="row comedor-form actividad-form">
      <div className="col-12">
        <form method="post" className="w-100" noValidate onSubmit={(event) => void submit(event)}>
          {data.non_field_errors.length > 0 && <div className="alert alert-danger"><ul className="errorlist nonfield">{data.non_field_errors.map((e, i) => <li key={i}>{e}</li>)}</ul></div>}
          <Seccion id="actividad" icono="fa-running" titulo="Datos de la actividad" subtitulo="Actividad del catálogo, vigencia y responsable">
            <div className="row mb-2 align-items-center">
              <span className="col-md-5 col-form-label fw-bold">Espacio comunitario</span>
              <div className="col-md-7"><span className="form-control-plaintext">{data.comedor.nombre}</span></div>
            </div>
            <FilaCampo id="id_categoria" label={f.categoria.label} errors={f.categoria.errors}>
              <select name="categoria" className={cls(f.categoria.errors, "form-control select form-select")} required id="id_categoria" value={categoria}
                onChange={(e) => { setCategoria(e.target.value); setCatalogo(""); }} {...aria(f.categoria.errors, "id_categoria")}>
                {f.categoria.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </FilaCampo>
            <FilaCampo id="id_catalogo_actividad" label={<>{f.catalogo_actividad.label}{f.catalogo_actividad.required ? "*" : ""}</>} errors={f.catalogo_actividad.errors}>
              <select name="catalogo_actividad" className={cls(f.catalogo_actividad.errors, "form-control select form-select")} required id="id_catalogo_actividad" value={catalogo}
                disabled={!categoria} onChange={(e) => setCatalogo(e.target.value)} {...aria(f.catalogo_actividad.errors, "id_catalogo_actividad")}>
                <option value="">Seleccionar</option>
                {options.map((o) => <option key={o.id} value={String(o.id)}>{o.actividad}</option>)}
              </select>
            </FilaCampo>
            <FilaCampo id="id_nombre_fantasia" label={f.nombre_fantasia.label} errors={f.nombre_fantasia.errors}>
              <input type="text" name="nombre_fantasia" className={cls(f.nombre_fantasia.errors, "form-control textinput")} maxLength={f.nombre_fantasia.max_length ?? undefined}
                id="id_nombre_fantasia" value={nombre} onChange={(e) => setNombre(e.target.value)} {...aria(f.nombre_fantasia.errors, "id_nombre_fantasia")} />
            </FilaCampo>
            <FilaCampo id="id_cantidad_personas" label={f.cantidad_personas.label} errors={f.cantidad_personas.errors} cantidad>
              <input type="number" name="cantidad_personas" className={cls(f.cantidad_personas.errors, "form-control numberinput")} min={f.cantidad_personas.min ?? undefined} step={1}
                id="id_cantidad_personas" value={cantidad} onChange={(e) => setCantidad(e.target.value)} {...aria(f.cantidad_personas.errors, "id_cantidad_personas")} />
            </FilaCampo>
            <FilaCampo id="id_vigencia_actividad_meses" label={f.vigencia_actividad_meses.label} errors={f.vigencia_actividad_meses.errors} cantidad>
              <input type="number" name="vigencia_actividad_meses" className={cls(f.vigencia_actividad_meses.errors, "form-control numberinput")} min={f.vigencia_actividad_meses.min ?? undefined}
                id="id_vigencia_actividad_meses" value={vigencia} onChange={(e) => setVigencia(e.target.value)} {...aria(f.vigencia_actividad_meses.errors, "id_vigencia_actividad_meses")} />
            </FilaCampo>
            <FilaCampo id="id_responsable_actividad" label={f.responsable_actividad.label} errors={f.responsable_actividad.errors}>
              <input type="text" name="responsable_actividad" className={cls(f.responsable_actividad.errors, "form-control textinput")} maxLength={f.responsable_actividad.max_length ?? undefined}
                id="id_responsable_actividad" value={responsable} onChange={(e) => setResponsable(e.target.value)} {...aria(f.responsable_actividad.errors, "id_responsable_actividad")} />
            </FilaCampo>
          </Seccion>
          <Seccion id="horarios" icono="fa-calendar-week" titulo="Días y horarios" subtitulo="Marcá los días que comparten el mismo horario">
            <p className="horario-ayuda">
              Ejemplo: Lunes, Miércoles y Viernes de 11:00 a 12:00 se cargan en un solo horario. Para un día con otro horario, usá "Nuevo horario".
            </p>
            <div id="schedule-rows" ref={rowsRef}>
              {groups.map((g) => (
                <div key={g.key} className="schedule-row">
                  <fieldset className="mb-3">
                    <legend className="form-label horario-dias-legend">Días</legend>
                    <div className="horario-dias">
                      {data.days.map((day) => {
                        const id = `dia-${g.key}-${day.id}`;
                        return <Fragment key={day.id}>
                          <input type="checkbox" className="dia-chip-input" id={id} name={`schedule_dias_${g.key}`} value={day.id}
                            checked={g.dias.includes(String(day.id))} onChange={(e) => toggleDay(g.key, String(day.id), e.target.checked)} />
                          <label className="dia-chip" htmlFor={id}>{day.nombre}</label>
                        </Fragment>;
                      })}
                    </div>
                    {g.errors.dias && <div className="invalid-feedback d-block">{g.errors.dias}</div>}
                  </fieldset>
                  <div className="row align-items-start">
                    <div className="col-md-4">
                      <label className="form-label" htmlFor={`hora-inicio-${g.key}`}>Hora inicio</label>
                      <input type="time" id={`hora-inicio-${g.key}`} name="schedule_hora_inicio" className="form-control" value={g.hora_inicio} onChange={(e) => patchGroup(g.key, { hora_inicio: e.target.value })} />
                      {g.errors.hora_inicio && <div className="invalid-feedback d-block">{g.errors.hora_inicio}</div>}
                    </div>
                    <div className="col-md-4">
                      <label className="form-label" htmlFor={`hora-fin-${g.key}`}>Hora fin</label>
                      <input type="time" id={`hora-fin-${g.key}`} name="schedule_hora_fin" className="form-control" value={g.hora_fin} onChange={(e) => patchGroup(g.key, { hora_fin: e.target.value })} />
                      {g.errors.hora_fin && <div className="invalid-feedback d-block">{g.errors.hora_fin}</div>}
                    </div>
                    <div className="col-md-4 pt-md-4 mt-2 mt-md-0 text-md-end">
                      <button type="button" className="btn btn-outline-danger btn-sm remove-schedule-row" disabled={groups.length <= 1}
                        onClick={() => setGroups((all) => all.filter((x) => x.key !== g.key))}>
                        <i className="fas fa-trash" aria-hidden="true" /> Quitar horario
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-outline-primary btn-sm mt-2" id="add-schedule-row" onClick={addGroup}>
              <i className="fas fa-plus" aria-hidden="true" /> Nuevo horario
            </button>
          </Seccion>
          {uncertain && <p role="alert" className="mb-2">{uncertain}</p>}
          <div className="sticky-actions">
            <div><a href={data.urls.volver} className="btn btn-secondary"><i className="fas fa-times mr-1" aria-hidden="true" /> Cancelar</a></div>
            <div><button type="submit" className="btn btn-success" disabled={pending || !!uncertain}><i className="fas fa-save mr-1" aria-hidden="true" /> {data.edit_mode ? "Actualizar actividad" : "Guardar actividad"}</button></div>
          </div>
        </form>
      </div>
    </div>
  </>;
}

function Content({ initial, endpoint }: { initial: ActividadData; endpoint: string }) {
  const [state, setState] = useState({ data: initial, revision: 0 });
  const { data, revision } = state;
  return <>
    <Alerts key={revision} messages={data.messages} />
    <NativeToasts key={`t${revision}`} messages={toasts(data.messages)} />
    <ActividadForm key={revision} data={data} endpoint={endpoint} rejected={(response) => setState((s) => ({ data: response, revision: s.revision + 1 }))} />
  </>;
}

function Page({ endpoint }: { endpoint: string }) {
  const [state] = useMainResource(endpoint, dataValid);
  return renderMain(state, "Cargando actividad…", (data) => {
    const label = data.edit_mode ? "Editar actividad" : "Agregar actividad";
    return {
      title: label,
      heading: data.edit_mode ? "Editar actividad del espacio" : "Agregar actividad del espacio",
      breadcrumb: <ol className="breadcrumb float-sm-right">
        <li className="breadcrumb-item"><a href={data.urls.comedor}>Comedor</a></li>
        <li className="breadcrumb-item active">{label}</li>
      </ol>,
      content: <Content initial={data} endpoint={endpoint} />,
    };
  });
}

type Params = { page: "create"; comedor: string } | { page: "edit"; comedor: string; pk: string };

// Native URLs of `comedores/urls.py`, with their trailing slashes.
const CREATE = /^\/comedores\/(\d+)\/actividades\/crear\/$/;
const EDIT = /^\/comedores\/(\d+)\/actividades\/(\d+)\/editar\/$/;

export const comedorActividadesRoute: RouteDefinition<Params> = {
  name: "comedores-actividades",
  match(pathname) {
    const create = CREATE.exec(pathname);
    if (create) return { page: "create", comedor: create[1] };
    const edit = EDIT.exec(pathname);
    return edit ? { page: "edit", comedor: edit[1], pk: edit[2] } : null;
  },
  render(params) {
    if (params.page === "create") return <Page key={`c${params.comedor}`} endpoint={`${API}${params.comedor}/crear/`} />;
    return <Page key={`e${params.pk}`} endpoint={`${API}${params.comedor}/${params.pk}/editar/`} />;
  },
};
