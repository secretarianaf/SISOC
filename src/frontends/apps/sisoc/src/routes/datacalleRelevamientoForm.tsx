/* eslint-disable react-refresh/only-export-components -- the form screen, its validator and its replaceable lookup live together. */
import { internal, messagesValid, record, renderCdf, text, useCdfPage, type CdfMessage } from "./cdfFrame";
import type { Choice } from "./datacalleSelect2";
import { PlanificarRelevamiento } from "./situacionCalle/relevamientos/PlanificarRelevamiento";

/**
 * DC01.02: create and edit of a relevamiento. The payload validator and the replaceable lookup live here;
 * the screen is `situacionCalle/relevamientos/PlanificarRelevamiento.tsx`. A POST is never retried.
 */
const API = "web/dispositivos/datacalle/relevamientos/";

type Field = {
  name: string; label: string; required: boolean; disabled: boolean; widget: string; help_text: string;
  value: string | string[] | boolean; attrs: Record<string, string>; choices?: Choice[];
};
type FieldError = { message: string; code: string };
export type RelevamientoFormData = {
  titulo: string; fields: Field[]; errors: Record<string, FieldError[]>; non_field_errors: string[]; can_add_dispositivo: boolean;
  urls: { cancel: string; add_dispositivo: string; municipios: string; localidades: string; dispositivos: string; relevadores: string };
  messages: CdfMessage[];
};

const choicesValid = (v: unknown) => Array.isArray(v) && v.every((c) => record(c) && text(c.value) && text(c.label));
const fieldValid = (f: unknown): f is Field => record(f) && text(f.name) && text(f.label) && typeof f.required === "boolean" &&
  typeof f.disabled === "boolean" && text(f.widget) && text(f.help_text) &&
  (text(f.value) || typeof f.value === "boolean" || (Array.isArray(f.value) && f.value.every(text))) &&
  record(f.attrs) && Object.values(f.attrs).every(text) && (f.choices === undefined || choicesValid(f.choices));

export function formValid(v: unknown): v is RelevamientoFormData {
  if (!record(v) || !record(v.urls) || !record(v.errors)) return false;
  return text(v.titulo) && Array.isArray(v.fields) && v.fields.every(fieldValid) &&
    Object.values(v.errors).every((list) => Array.isArray(list) && list.every((e) => record(e) && text(e.message) && text(e.code))) &&
    Array.isArray(v.non_field_errors) && v.non_field_errors.every(text) && typeof v.can_add_dispositivo === "boolean" &&
    ["cancel", "add_dispositivo", "municipios", "localidades", "dispositivos", "relevadores"].every((k) => internal((v.urls as Record<string, unknown>)[k])) &&
    messagesValid(v.messages);
}

/** The template's `fetch(url + '?' + params)`, same session; replaceable in tests. */
export const lookups = {
  load: (url: string): Promise<unknown> => fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } }).then((r) => r.json()),
};

export function RelevamientoForm({ id }: { id?: string }) {
  const state = useCdfPage(id ? `${API}${id}/formulario/` : `${API}formulario/`, formValid);
  return renderCdf(state, (data) => ({
    title: data.titulo,
    breadcrumb: null,
    backHref: data.urls.cancel,
    content: <PlanificarRelevamiento data={data} endpoint={id ? `${API}${id}/editar/` : `${API}crear/`} edit={Boolean(id)} />,
  }));
}
