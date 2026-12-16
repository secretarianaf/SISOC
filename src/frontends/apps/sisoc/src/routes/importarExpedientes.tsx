/* eslint-disable react-refresh/only-export-components -- route module: validators and the navigation seam are exported for the tests. */
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { leerCookie } from "@sisoc/api";
import { Filters, Pagination, filtersConfigValid, type Favorites, type FiltersConfig } from "./listControls";
import { accepted, internal, record, renderMain, text, useMainResource, webClient } from "./MainFrame";
import { NativeToasts, resetAfterRejectedPost } from "./nativeParity";
import type { RouteDefinition } from "./types";

/**
 * EX02: `importarexpediente_list.html`, `importarexpediente_detail.html`, `upload.html` and
 * `importarexpediente_acreditacion_upload.html`. The API under `/api/web/comedores/importarexpedientes/` runs the native
 * views; the import, the validation and the physical delete are the native synchronous code. Messages queued by a native redirect are
 * shown by the destination list; a rejection that stays on the form comes back in the body. A POST is never retried.
 */
type Message = { message: string; level: "success" | "error" | "warning" | "info" };
type Page = { is_paginated: boolean; number: number; num_pages: number; count: number; previous: number | null; next: number | null; range: (number | string)[]; query_without_page: string };
type Row = {
  id: number; numero_expediente_pago: string; archivo: string; periodo_pago: string; periodo_orden: string; usuario: string; fecha_subida: string;
  count_exitos: string; count_errores: string; importacion_completada: string; detail_url: string; download_url: string; tipo_lote?: string;
};
type Lote = { tipo: string; periodo: string; periodo_cerrado: boolean | null; es_complementario: boolean; principal_label: string | null; principal_url: string | null; motivo: string };
export type ListData = { filters_config: FiltersConfig; favorites: Favorites; urls: { list: string; upload: string; plantilla?: string }; results: Row[]; page: Page; messages: Message[] };
type ErrorRow = { id: number; batch_id: number; fila: string; mensaje: string; archivo: string; detail_url: string };
export type DetailData = {
  batch: { id: number; label: string; importacion_completada: boolean }; counts: { validos: number; errores: number; con_acreditacion: number };
  can_update_acreditacion: boolean; can_undo_import?: boolean; delete_unimported_url?: string | null; undo_unavailable_reason?: string | null;
  urls: { list: string; ajax: string }; query: string; results: ErrorRow[]; page: Page; messages: Message[]; lote?: Lote;
};
type Field = { name: string; label: string; type: "file" | "select" | "checkbox" | "textarea"; required: boolean; accept: string; help_text?: string; choices?: { value: string; label: string }[]; value?: string | boolean };
/** Upload fields shown only when the batch type is "complementario". */
const SOLO_COMPLEMENTARIO = ["lote_principal", "motivo_complementario"];
export type UploadData = { fields: Field[]; list_url: string; messages: Message[] };
export type DatesData = { batch: { id: number; label: string }; fields: Field[]; list_url: string; messages: Message[] };

const API = "web/comedores/importarexpedientes/";
const LIST = "/importarexpedientes/listar";
const LEVELS = ["success", "error", "warning", "info"];
const int = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const messagesValid = (v: unknown): v is Message[] => Array.isArray(v) && v.every((m) => record(m) && text(m.message) && LEVELS.includes(m.level as string));
const pageValid = (v: unknown): v is Page => record(v) && typeof v.is_paginated === "boolean" && int(v.number) && int(v.num_pages) && int(v.count) &&
  (v.previous === null || int(v.previous)) && (v.next === null || int(v.next)) && text(v.query_without_page) &&
  Array.isArray(v.range) && v.range.every((n) => int(n) || text(n));
const loteValid = (v: unknown): v is Lote => record(v) && text(v.tipo) && text(v.periodo) && (v.periodo_cerrado === null || typeof v.periodo_cerrado === "boolean") &&
  typeof v.es_complementario === "boolean" && (v.principal_label === null || text(v.principal_label)) && (v.principal_url === null || internal(v.principal_url)) && text(v.motivo);
const fieldValid = (f: unknown): f is Field => record(f) && text(f.name) && text(f.label) && ["file", "select", "checkbox", "textarea"].includes(f.type as string) &&
  (f.help_text === undefined || text(f.help_text)) &&
  typeof f.required === "boolean" && text(f.accept) && (f.choices === undefined || (Array.isArray(f.choices) && f.choices.every((c) => record(c) && text(c.value) && text(c.label))));

export function listValid(v: unknown): v is ListData {
  return record(v) && filtersConfigValid(v.filters_config) && record(v.favorites) && text(v.favorites.section) && internal(v.favorites.url) &&
    internal(v.favorites.detail_url_template) && record(v.urls) && internal(v.urls.list) && internal(v.urls.upload) && (v.urls.plantilla === undefined || internal(v.urls.plantilla)) && pageValid(v.page) && messagesValid(v.messages) &&
    Array.isArray(v.results) && v.results.every((r) => record(r) && int(r.id) && internal(r.detail_url) && internal(r.download_url) && (r.tipo_lote === undefined || text(r.tipo_lote)) &&
      ["numero_expediente_pago", "archivo", "periodo_pago", "periodo_orden", "usuario", "fecha_subida", "count_exitos", "count_errores", "importacion_completada"].every((k) => text(r[k])));
}
export function detailValid(v: unknown): v is DetailData {
  return record(v) && record(v.batch) && int(v.batch.id) && text(v.batch.label) && typeof v.batch.importacion_completada === "boolean" &&
    record(v.counts) && int(v.counts.validos) && int(v.counts.errores) && int(v.counts.con_acreditacion) && typeof v.can_update_acreditacion === "boolean" &&
    (v.can_undo_import === undefined || typeof v.can_undo_import === "boolean") &&
    (v.delete_unimported_url == null || internal(v.delete_unimported_url)) &&
    (v.undo_unavailable_reason == null || text(v.undo_unavailable_reason)) && (v.lote === undefined || loteValid(v.lote)) &&
    record(v.urls) && internal(v.urls.list) && internal(v.urls.ajax) && text(v.query) && pageValid(v.page) && messagesValid(v.messages) &&
    Array.isArray(v.results) && v.results.every((r) => record(r) && int(r.id) && int(r.batch_id) && text(r.fila) && text(r.mensaje) && text(r.archivo) && internal(r.detail_url));
}
export function uploadValid(v: unknown): v is UploadData {
  return record(v) && Array.isArray(v.fields) && v.fields.every(fieldValid) && internal(v.list_url) && messagesValid(v.messages);
}
export function datesValid(v: unknown): v is DatesData {
  return record(v) && record(v.batch) && int(v.batch.id) && text(v.batch.label) && Array.isArray(v.fields) && v.fields.every(fieldValid) && internal(v.list_url) && messagesValid(v.messages);
}

/** Full-page navigation after a native redirect; replaceable in tests. */
export const importarExpedientesNavigation = { assign: (to: string) => window.location.assign(to) };

const Migas = ({ actual }: { actual: string }) => (
  <ol className="breadcrumb float-sm-right">
    <li className="breadcrumb-item"><a href={LIST}>Importar Expedientes</a></li>
    <li className="breadcrumb-item active">{actual}</li>
  </ol>
);

// --- `listSort.js`: client sort of the visible page --------------------------

function parseDateForSort(value: string): number | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day ? parsed.getTime() : null;
}
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** `cells`: the text of each cell; `attr`: the `data-<column>` value of the first cell that carries it (empty here but for the period). */
function sortRows<T>(rows: T[], columns: string[], column: string, direction: "asc" | "desc", cells: (r: T) => string[], attr: (r: T, column: string) => string): T[] {
  const index = columns.indexOf(column);
  return [...rows].sort((a, b) => {
    let av = attr(a, column), bv = attr(b, column);
    if (av === "" && bv === "") { av = cells(a)[index]?.trim() ?? ""; bv = cells(b)[index]?.trim() ?? ""; }
    let an = parseDateForSort(av), bn = parseDateForSort(bv), numeric = an !== null && bn !== null;
    if (!numeric) {
      an = parseFloat(av); bn = parseFloat(bv);
      numeric = !Number.isNaN(an) && !Number.isNaN(bn) && av !== "" && bv !== "";
    }
    const order = numeric ? (an as number) - (bn as number) : plain(av).localeCompare(plain(bv), "es", { sensitivity: "base" });
    return direction === "asc" ? order : -order;
  });
}

function useSort<T>(rows: T[], columns: string[], cells: (r: T) => string[], attr: (r: T, c: string) => string) {
  type View = { source: T[]; shown: T[]; column: string | null; direction: "asc" | "desc" | null };
  const [stored, setStored] = useState<View>({ source: rows, shown: rows, column: null, direction: null });
  const [touched, setTouched] = useState<string[]>([]);
  // A new page of rows (a search) starts unsorted, like the replaced tbody.
  const view: View = stored.source === rows ? stored : { source: rows, shown: rows, column: null, direction: null };
  const sortBy = (column: string) => {
    const direction = view.column === column ? (view.direction === "asc" ? "desc" : view.direction === "desc" ? null : "asc") : "asc";
    setTouched((current) => (current.includes(column) ? current : [...current, column]));
    setStored({ source: rows, shown: direction ? sortRows(view.shown, columns, column, direction, cells, attr) : view.shown, column: direction ? column : null, direction });
  };
  const header = (column: string, index: number, title: string) => {
    const active = view.column === column;
    const icon = active ? `fas sort-icon fa-sort-${view.direction === "asc" ? "up" : "down"}`
      : touched.includes(column) ? "fas sort-icon fa-sort" : "fas fa-sort sort-icon";
    return <th key={index} className={`sortable${active && view.direction ? ` sort-${view.direction}` : ""}`} data-column={column} onClick={() => sortBy(column)}>
      {title}
      <i className={icon} />
    </th>;
  };
  return { shown: view.shown, header };
}

// --- List --------------------------------------------------------------------

/** Same visual language as `cdfCargaMasiva` (#3024): `cdf.css` plus the module adjustments. */
const ESTILOS = (
  <>
    <link rel="stylesheet" href="/static/custom/css/cdf.css" />
    <link rel="stylesheet" href="/static/custom/css/importarexpediente.css" />
  </>
);
const LIST_COLUMNS = ["numero_expediente_pago", "nombre", "periodo_pago", "tipo_lote"];
const LIST_TITLES = ["Expediente", "Archivo", "Período", "Tipo"];
const listCells = (r: Row) => [r.numero_expediente_pago, r.archivo, r.periodo_pago, r.tipo_lote ?? ""];
const plural = (n: number, palabra: string) => `${n} ${palabra}${n === 1 ? "" : "s"}`;

function Vacio({ icon, titulo, texto, columnas }: { icon: string; titulo: string; texto: string; columnas: number }) {
  return (
    <tr><td colSpan={columnas}><div className="cdf-empty">
      <i className={`fas ${icon}`} aria-hidden="true" />
      <p className="cdf-empty-t">{titulo}</p>
      <p className="cdf-empty-s">{texto}</p>
    </div></td></tr>
  );
}

export function ListContent({ data }: { data: ListData }) {
  const { shown, header } = useSort(data.results, LIST_COLUMNS, listCells, (r, c) => (c === "periodo_pago" ? r.periodo_orden : ""));
  return (
    <>
      <link rel="stylesheet" href="/static/custom/css/comedoresSearchBar.css" />
      <link rel="stylesheet" href="/static/custom/css/poncho_listados.css" />
      {ESTILOS}
      <NativeToasts messages={data.messages} />
      <h2 className="text-center mb-4 poncho-titulo">Buscar Expedientes de Pago</h2>
      <Filters config={data.filters_config} action={data.urls.list} favorites={data.favorites} />
      <div className="row mt-3">
        <div className="col-12 d-flex flex-wrap justify-content-end gap-2 search-actions">
          <a href={LIST} className="poncho-btn poncho-btn--neutro" data-restablecer-filtros-favoritos="true">Resetear</a>
        </div>
      </div>
      <div className="cdf-page mt-4">
        <section className="cdf-card" aria-labelledby="exp-lotes">
          <div className="cdf-card-head" id="exp-lotes">
            <i className="fas fa-history" aria-hidden="true" />Lotes importados
            {data.page.count > 0 && <span className="cdf-head-tools cdf-cm-head-count">{plural(data.page.count, "lote")}</span>}
          </div>
          <div className="cdf-card-body--flush cdf-tbl-scroll">
            <table className="cdf-table table-comedor-moderno">
              <thead>
                <tr>
                  {LIST_COLUMNS.map((c, i) => header(c, i, LIST_TITLES[i]))}
                  <th>Resultado de la validación</th>
                  <th>Importación</th>
                  <th className="text-end notexport">Acciones</th>
                </tr>
              </thead>
              <tbody id="importarexpedientes-tbody">
                {shown.length ? shown.map((r) => (
                  <tr key={r.id}>
                    <td className="fw-bold text-nowrap">{r.numero_expediente_pago}</td>
                    <td>
                      <a href={r.detail_url} className="link-handler" title="Ver detalles">{r.archivo}</a>
                      <div className="cdf-td-muted small">Subido el {r.fecha_subida} por {r.usuario}</div>
                    </td>
                    <td data-periodo={r.periodo_orden} className="text-nowrap">{r.periodo_pago}</td>
                    <td>{r.tipo_lote && <span className={`cdf-pill ${r.tipo_lote === "Complementario" ? "cdf-pill--gold" : "cdf-pill--teal"}`}>{r.tipo_lote}</span>}</td>
                    <td>
                      <span className="cdf-cm-conteo">
                        <span className="cdf-cm-chip cdf-cm-chip--ok" title="Registros válidos"><i className="fas fa-check" aria-hidden="true" /><span className="visually-hidden">Válidos:</span>{r.count_exitos}</span>
                        <span className="cdf-cm-chip cdf-cm-chip--error" title="Registros con errores"><i className="fas fa-times" aria-hidden="true" /><span className="visually-hidden">Con errores:</span>{r.count_errores}</span>
                      </span>
                    </td>
                    <td>{r.importacion_completada === "Si" ? <span className="cdf-pill cdf-pill--success">Completada</span> : <span className="cdf-pill cdf-pill--muted">Pendiente</span>}</td>
                    <td className="text-end">
                      <div className="cdf-actions justify-content-end flex-nowrap">
                        <a href={r.detail_url} className="cdf-btn cdf-btn--primary link-handler" title="Ver detalle"><i className="fas fa-eye" aria-hidden="true" />Ver</a>
                        <a href={r.download_url} className="cdf-btn" title="Descargar archivo adjunto" aria-label="Descargar archivo adjunto"><i className="fas fa-download" aria-hidden="true" /><span className="visually-hidden">Descargar</span></a>
                      </div>
                    </td>
                  </tr>
                )) : <Vacio columnas={7} icon="fa-inbox" titulo="No hay expedientes disponibles" texto="Cuando importe un archivo, va a aparecer acá para revisarlo y completar la importación." />}
              </tbody>
            </table>
          </div>
          <div id="pagination-container" className="cdf-card-foot">
            <Pagination paginated={data.page.is_paginated} number={data.page.number} previous={data.page.previous} next={data.page.next} range={data.page.range}
              href={(n) => `?${data.page.query_without_page}page=${n}`} count={shown.length ? data.page.count : null} />
          </div>
        </section>
      </div>
    </>
  );
}

function ListPage() {
  const [state] = useMainResource(`${API}${window.location.search}`, listValid);
  return renderMain(state, "Cargando lotes…", (data) => ({
    title: "Importar Expedientes", breadcrumb: <Migas actual="Listar" />, content: <ListContent data={data} />,
    appHeader: (
      <div className="cdf-page cdf-actions justify-content-start justify-content-lg-end">
        {data.urls.plantilla && <a href={data.urls.plantilla} className="cdf-btn cdf-btn--gold" title="Descargar un Excel de ejemplo con las columnas que lleva el archivo"><i className="fas fa-file-excel" aria-hidden="true" />Descargar planilla de ejemplo</a>}
        <a href={data.urls.upload} className="cdf-btn cdf-btn--primary" title="Importar Nuevo Archivo"><i className="fas fa-upload" aria-hidden="true" />Importar Nuevo Archivo</a>
      </div>
    ),
  }));
}

// --- Detail ------------------------------------------------------------------

const UNCERTAIN = "No se pudo confirmar el resultado. Revise el listado de lotes antes de volver a intentar.";
const DETAIL_COLUMNS = ["fila"];

/** The two native `data-confirm-click` forms: confirm, post once, follow the native redirect. */
function ActionButton({ endpoint, confirm, className, icon, label, title, busy, setBusy, setError, native = false }: {
  endpoint: string; confirm: string; className: string; icon: string; label: string; title: string; busy: boolean; setBusy: (b: boolean) => void; setError: (e: string) => void; native?: boolean;
}) {
  const lock = useRef(false);
  async function submit(event: FormEvent) {
    if (lock.current || !window.confirm(confirm)) { event.preventDefault(); return; }
    lock.current = true;
    if (native) return;
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const { data, status } = await webClient.post(endpoint, new URLSearchParams(), { validateStatus: (s: number) => accepted(s) || [400, 409, 500].includes(s) });
      if (record(data) && internal(data.redirect) && [200, 400, 409, 500].includes(status)) { importarExpedientesNavigation.assign(data.redirect); return; }
      setError(status === 403 && record(data) && text(data.detail) ? data.detail : UNCERTAIN);
    } catch { setError(UNCERTAIN); }
    lock.current = false; setBusy(false);
  }
  return (
    <form method="post" action={native ? endpoint : ""} className="d-inline" onSubmit={(e) => void submit(e)}>
      <input type="hidden" name="csrfmiddlewaretoken" value={leerCookie("csrftoken") ?? ""} />
      <button type="submit" className={className} title={title} disabled={busy}><i className={icon} aria-hidden="true" />{label}</button>
    </form>
  );
}

/** The batch actions, with the same conditions as before, in the footer of the batch card. */
function LoteAcciones({ data, setError }: { data: DetailData; setError: (e: string) => void }) {
  const [busy, setBusy] = useState(false);
  const id = data.batch.id;
  return (
    <div className="cdf-card-foot exp-acciones">
      <div className="cdf-actions">
        {data.delete_unimported_url && <ActionButton native endpoint={data.delete_unimported_url} confirm="¿Eliminar este archivo? Se borra el lote completo y no se puede recuperar." className="cdf-btn cdf-btn--danger" icon="fas fa-trash" label="Eliminar Archivo" title="Eliminar Archivo" busy={busy} setBusy={setBusy} setError={setError} />}
        {data.can_undo_import && <ActionButton endpoint={`${API}${id}/borrar-datos/`} confirm="¿Deshacer la importación? Se borran los expedientes de este lote y los comedores vuelven al estado que tenían antes de importarlo." className="cdf-btn cdf-btn--danger" icon="fas fa-undo" label="Deshacer importación" title="Deshacer importación" busy={busy} setBusy={setBusy} setError={setError} />}
        {data.undo_unavailable_reason && <span className="cdf-td-muted small">{data.undo_unavailable_reason}</span>}
      </div>
      <div className="cdf-actions">
        {data.can_update_acreditacion && <a href={`/importarexpedientes/${id}/fechas-acreditacion/`} className="cdf-btn cdf-btn--gold" title="Actualizar fechas de acreditación"><i className="fas fa-calendar-check" aria-hidden="true" />Actualizar fechas de acreditación</a>}
        {!data.batch.importacion_completada && <ActionButton endpoint={`${API}${id}/importar/`} confirm="¿Confirmar importación del lote?" className="cdf-btn cdf-btn--primary" icon="fas fa-upload" label="Completar Importación" title="Importar datos" busy={busy} setBusy={setBusy} setError={setError} />}
      </div>
    </div>
  );
}

function Destacado({ icon, titulo, valor, oro }: { icon: string; titulo: string; valor: ReactNode; oro?: boolean }) {
  return (
    <div className={`exp-destacado ${oro ? "exp-destacado--gold" : "exp-destacado--teal"}`}>
      <i className={`fas ${icon} exp-destacado-i`} aria-hidden="true" />
      <div>
        <div className="exp-destacado-label">{titulo}</div>
        <div className="exp-destacado-valor">{valor}</div>
      </div>
    </div>
  );
}

function Dato({ icon, titulo, valor }: { icon: string; titulo: string; valor: ReactNode }) {
  return (
    <div className="cdf-info-item">
      <i className={`fas ${icon}`} aria-hidden="true" />
      <div>
        <div className="cdf-info-label">{titulo}</div>
        <div className="cdf-info-value">{valor}</div>
      </div>
    </div>
  );
}

function LoteResumen({ lote }: { lote: Lote }) {
  return (
    <>
      <div className="exp-destacados">
        <Destacado icon="fa-layer-group" titulo="Tipo de lote" valor={lote.tipo} oro={lote.es_complementario} />
        <Destacado icon="fa-calendar-alt" titulo="Período" valor={<>{lote.periodo}{lote.periodo_cerrado !== null && <>{" "}<span className={`cdf-pill ${lote.periodo_cerrado ? "cdf-pill--muted" : "cdf-pill--success"}`}>{lote.periodo_cerrado ? "Cerrado" : "Abierto"}</span></>}</>} />
      </div>
      {lote.es_complementario && (
        <div className="cdf-info-grid mb-4">
          <Dato icon="fa-link" titulo="Principal asociada" valor={lote.principal_url ? <a href={lote.principal_url}>{lote.principal_label}</a> : "Sin principal"} />
          <Dato icon="fa-comment-alt" titulo="Motivo" valor={lote.motivo || "Sin información"} />
        </div>
      )}
    </>
  );
}

function Stat({ tono, icon, value, title }: { tono: "ok" | "error" | "gold"; icon: string; value: number; title: string }) {
  return (
    <div className="exp-stat">
      <span className={`exp-stat-i exp-stat-i--${tono}`}><i className={`fas ${icon}`} aria-hidden="true" /></span>
      <div>
        <div className="exp-stat-v">{value}</div>
        <div className="exp-stat-l">{title}</div>
      </div>
    </div>
  );
}

export function DetailContent({ initial, error, setError = () => undefined }: { initial: DetailData; error: string; setError?: (e: string) => void }) {
  const [data, setData] = useState(initial);
  const [consulta, setConsulta] = useState(initial.query);
  const [termino, setTermino] = useState(initial.query);
  const [cargando, setCargando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [consultada, setConsultada] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const control = useRef<AbortController>(undefined);
  const buscar = useCallback((query: string, page = 1) => {
    setTermino(query); setConsultada(true);
    control.current?.abort();
    const controller = new AbortController();
    control.current = controller;
    setCargando(true);
    const params = new URLSearchParams({ busqueda: query });
    if (page > 1) params.set("page", String(page));
    webClient.get(`${API}${initial.batch.id}/?${params}`, { signal: controller.signal, validateStatus: accepted }).then(({ data: body, status }: { data: unknown; status?: number }) => {
      if (controller.signal.aborted) return;
      if (status !== 200 || !detailValid(body)) throw new Error("invalid");
      setData((current) => ({ ...current, results: body.results, page: body.page }));
      setFallo(false); setCargando(false);
    }).catch(() => { if (!controller.signal.aborted) { setFallo(true); setCargando(false); } });
  }, [initial.batch.id]);
  useEffect(() => {
    // Native script: an initial value runs the search once on load.
    const start = initial.query.trim() ? setTimeout(() => buscar(initial.query.trim()), 0) : undefined;
    return () => { clearTimeout(start); clearTimeout(timer.current); control.current?.abort(); };
  }, [initial.query, buscar]);
  const cells = useCallback((r: ErrorRow) => [r.fila], []);
  const none = useCallback(() => "", []);
  const { shown, header } = useSort(data.results, DETAIL_COLUMNS, cells, none);
  const onPagination = (e: MouseEvent<HTMLDivElement>) => {
    const link = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href*="page="]');
    if (!link) return;
    e.preventDefault();
    buscar(termino, Number(new URL(link.href).searchParams.get("page")) || 1);
  };
  const page = data.page;
  return (
    <>
      <link rel="stylesheet" href="/static/custom/css/comedoresSearchBar.css" />
      <link rel="stylesheet" href="/static/custom/css/poncho_listados.css" />
      {ESTILOS}
      <NativeToasts messages={[...data.messages, ...(error ? [{ message: error, level: "error" as const }] : [])]} />
      <div className="cdf-page cdf-cm">
        <section className="cdf-card" aria-labelledby="exp-lote">
          <div className="cdf-card-head" id="exp-lote">
            <i className="fas fa-file-invoice-dollar" aria-hidden="true" />Detalle del lote
            <span className="cdf-head-tools">
              {data.batch.importacion_completada ? <span className="cdf-pill cdf-pill--success">Importación completada</span> : <span className="cdf-pill cdf-pill--muted">Pendiente de importar</span>}
            </span>
          </div>
          <div className="cdf-card-body">
            <p className="cdf-td-muted small text-break mb-3">{data.batch.label}</p>
            {data.lote && <LoteResumen lote={data.lote} />}
            <div className="exp-stats">
              <Stat tono="ok" icon="fa-check" value={data.counts.validos} title="Registros válidos" />
              <Stat tono="error" icon="fa-times" value={data.counts.errores} title="Registros con errores" />
              <Stat tono="gold" icon="fa-calendar-check" value={data.counts.con_acreditacion} title="Con acreditación" />
            </div>
          </div>
          <LoteAcciones data={initial} setError={setError} />
        </section>

        <section className="cdf-card exp-errores" aria-labelledby="exp-errores">
          <div className="cdf-card-head" id="exp-errores">
            <i className="fas fa-exclamation-triangle" aria-hidden="true" />Errores de validación
            <span className="cdf-head-tools cdf-cm-head-count">{plural(data.counts.errores, "fila")}</span>
          </div>
          <div className="cdf-card-body pb-0">
            <div className="poncho-search poncho-search--solo">
              <div className="poncho-search__box">
                <input type="search" id="ajax-search-input" className="poncho-search__input" placeholder="Buscar por Fila" title="Ingresar una Fila." autoComplete="off" aria-label="Ingresar una Fila."
                  value={consulta}
                  onChange={(e) => { const v = e.target.value; setConsulta(v); clearTimeout(timer.current); timer.current = setTimeout(() => buscar(v.trim()), 300); }}
                  onKeyDown={(e) => { if (e.key === "Escape") { clearTimeout(timer.current); setConsulta(""); buscar(""); } }} />
                <button type="button" id="ajax-search-go" className="poncho-search__go" aria-label="Buscar" onClick={() => { clearTimeout(timer.current); buscar(consulta.trim()); }}>
                  <i className="fas fa-search" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="poncho-search__meta"><span id="ajax-results-count">{consultada && termino.trim() ? `${data.page.count} resultado(s) encontrado(s)` : ""}</span></div>
            <div id="ajax-loading-indicator" className="text-center py-3" style={{ display: cargando ? "block" : "none" }}>
              <div className="spinner-border" role="status"><span className="sr-only">Cargando...</span></div>
            </div>
          </div>
          <div className="cdf-card-body--flush cdf-tbl-scroll">
            <table className="cdf-table table-comedor-moderno">
              <thead><tr>{header("fila", 0, "Fila")}<th>Error</th></tr></thead>
              <tbody id="importarexpedientes-tbody" style={{ opacity: cargando ? 0.5 : 1 }}>
                {fallo ? <tr><td colSpan={2} className="text-center text-danger py-4">Error al cargar los datos. Intente nuevamente.</td></tr>
                  : shown.length ? shown.map((r) => (
                    <tr key={r.id}>
                      <td className="fw-bold">{r.fila}</td>
                      <td><span className="exp-error"><i className="fas fa-times-circle" aria-hidden="true" /><span>{r.mensaje}</span></span></td>
                    </tr>
                  )) : <Vacio columnas={2} icon="fa-check-circle" titulo="No hay errores para mostrar" texto="No hay filas con error en este archivo o en esta búsqueda." />}
              </tbody>
            </table>
          </div>
          <div id="pagination-container" className="cdf-card-foot" onClick={onPagination}>
            <Pagination paginated={page.is_paginated} number={page.number} previous={page.previous} next={page.next} range={page.range} count={shown.length ? page.count : null}
              href={(n) => `?${termino ? `busqueda=${encodeURIComponent(termino)}&` : ""}${page.query_without_page}page=${n}`} />
          </div>
        </section>
      </div>
    </>
  );
}

function DetailPage({ id }: { id: string }) {
  const [state] = useMainResource(`${API}${id}/${window.location.search}`, detailValid);
  const [error, setError] = useState("");
  return renderMain(state, "Cargando lote…", (data) => ({
    title: "Importar Expedientes - Detalle", breadcrumb: <Migas actual="Detalle" />, content: <DetailContent initial={data} error={error} setError={setError} />,
  }));
}

// --- Upload and accreditation dates -------------------------------------------

/** `upload.html` icons the alert; `importarexpediente_acreditacion_upload.html` prints the text only (and its error class is `alert-error`). */
function Alerts({ messages, close, icons }: { messages: Message[]; close: (i: number) => void; icons: boolean }) {
  if (!messages.length) return null;
  return (
    <div className="mb-3">
      {messages.map((m, i) => {
        const error = icons && m.level === "error";
        const tag = icons && error ? "danger" : m.level;
        return (
          <div key={i} className={`alert alert-${tag} alert-dismissible fade show${error ? " d-flex align-items-center" : ""}`} role="alert">
            {icons ? <><i className={`fas ${error ? "fa-exclamation-circle" : "fa-info-circle"} mr-2`} aria-hidden="true" /><span>{m.message}</span></> : <>{m.message}{" "}</>}
            <button type="button" className="btn-close" aria-label="Close" onClick={() => close(i)} />
          </div>
        );
      })}
    </div>
  );
}

/** Drop zone like `cdfCargaMasiva`: the input covers it, so a click or a drop fills the form's own input. */
function ZonaArchivo({ field }: { field: Field }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [encima, setEncima] = useState(false);
  const id = `id_${field.name}`;
  return (
    <div id={`div_${id}`} className="mb-3">
      <label htmlFor={id} className={`cdf-cm-drop exp-drop${encima ? " is-over" : ""}${archivo ? " is-ready" : ""}`} id="exp-drop">
        <input type="file" name={field.name} className="form-control" accept={field.accept} id={id} required
          onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          onDragEnter={() => setEncima(true)} onDragOver={() => setEncima(true)} onDragLeave={() => setEncima(false)} onDrop={() => setEncima(false)} />
        <i className="fas fa-cloud-upload-alt" aria-hidden="true" />
        <span className="cdf-cm-drop-t" id="exp-drop-texto">
          {archivo ? `${archivo.name} (${Math.max(1, Math.round(archivo.size / 1024))} KB)` : <>Arrastre el archivo acá o <u>elíjalo desde su equipo</u></>}
        </span>
        <span className="cdf-cm-drop-s">{field.label}</span>
      </label>
    </div>
  );
}

function CrispyFields({ fields, fileKey }: { fields: Field[]; fileKey: number }) {
  const inicial = fields.find((f) => f.name === "tipo_lote")?.value;
  const [tipo, setTipo] = useState(typeof inicial === "string" ? inicial : "");
  const tieneTipo = fields.some((f) => f.name === "tipo_lote");
  const campo = (f: Field) => {
    const id = `id_${f.name}`;
    const oculto = tieneTipo && SOLO_COMPLEMENTARIO.includes(f.name) && tipo !== "complementario";
    const ayuda = f.help_text ? <div className="form-text">{f.help_text}</div> : null;
    if (f.type === "file") return <ZonaArchivo key={`${f.name}:${fileKey}`} field={f} />;
    if (f.type === "checkbox") {
      return <div key={f.name} className="mb-3"><div id={`div_${id}`} className="form-check">
        <input type="checkbox" name={f.name} className="checkboxinput form-check-input" id={id} defaultChecked={f.value === true} />{" "}
        <label htmlFor={id} className="form-check-label">{f.label}</label>
      </div></div>;
    }
    const label = <label htmlFor={id} className={`form-label${f.required ? " requiredField" : ""}`}>{f.label}{f.required && <span className="asteriskField">*</span>}</label>;
    const control = f.type === "textarea"
      ? <textarea name={f.name} className="textarea form-control" id={id} rows={2} defaultValue={String(f.value ?? "")} />
      : <><select name={f.name} className="select form-select" id={id} defaultValue={String(f.value ?? "")}
        onChange={f.name === "tipo_lote" ? (e) => setTipo(e.target.value) : undefined}>
        {(f.choices ?? []).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>{" "}</>;
    return <div key={f.name} id={`div_${id}`} className="mb-3" hidden={oculto}>
      {label}{" "}
      {control}
      {ayuda}
    </div>;
  };
  // The options that follow the file (delimiter and header) go side by side, as in `upload.html`.
  const corte = fields.findIndex((f) => f.type === "file") + 1;
  const despues = corte > 0 ? fields.slice(corte) : [];
  return (
    <>
      {(corte > 0 ? fields.slice(0, corte) : fields).map(campo)}
      {despues.length > 0 && <div className="row g-3 mt-1 align-items-end">{despues.map((f) => <div key={f.name} className="col-sm-6">{campo(f)}</div>)}</div>}
    </>
  );
}

/** `busyLabel` marks the upload page: its rejected POST is a redirect (alerts and toast); the dates page re-renders (alerts above its form); both also raise the layout toast. */
function UploadForm({ fields, endpoint, initial, busyLabel, submit, cancel, children }: {
  fields: Field[]; endpoint: string; initial: Message[]; busyLabel?: boolean; submit: ReactNode; cancel: string; children: (form: ReactNode) => ReactNode;
}) {
  const [messages, setMessages] = useState(initial);
  const [fileKey, setFileKey] = useState(0);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true; setPending(true);
    try {
      const { data, status } = await webClient.post(endpoint, new FormData(event.currentTarget), { validateStatus: (s: number) => accepted(s) || [400, 409, 415].includes(s) });
      if (record(data) && data.ok === true && internal(data.redirect)) { importarExpedientesNavigation.assign(data.redirect); return; }
      if ([400, 409].includes(status) && record(data) && messagesValid(data.messages)) {
        setMessages(data.messages); setFileKey((k) => k + 1); resetAfterRejectedPost();
      } else setMessages([{ level: "error", message: status === 403 && record(data) && text(data.detail) ? data.detail : UNCERTAIN }]);
    } catch { setMessages([{ level: "error", message: UNCERTAIN }]); }
    busy.current = false; setPending(false);
  }
  const controles = (
    <>
      <CrispyFields fields={fields} fileKey={fileKey} />
      <div className="cdf-actions mt-3">
        {busyLabel ? <button id="csv-upload-btn" className={`cdf-btn cdf-btn--primary${pending ? " disabled" : ""}`} type="submit" disabled={pending}>
          {pending ? <><span className="spinner-border spinner-border-sm" role="status" aria-hidden="true" /> Procesando…</> : <><i className="fas fa-check-double" aria-hidden="true" />Subir y validar</>}
        </button> : <button className="cdf-btn cdf-btn--primary" type="submit" disabled={pending}>{submit}</button>}
        <a href={cancel} className="cdf-btn">Cancelar</a>
      </div>
    </>
  );
  return (
    <>
      <NativeToasts messages={messages} />
      <Alerts messages={messages} icons={Boolean(busyLabel)} close={(i) => setMessages((m) => m.filter((_, j) => j !== i))} />
      <form id={busyLabel ? "csv-upload-form" : undefined} method="post" encType="multipart/form-data" onSubmit={(e) => void send(e)}>
        <input type="hidden" name="csrfmiddlewaretoken" value={leerCookie("csrftoken") ?? ""} />
        {children(controles)}
      </form>
    </>
  );
}

function Paso({ n, titulo, texto, children }: { n: number; titulo: string; texto: ReactNode; children?: ReactNode }) {
  return (
    <li className="cdf-cm-paso">
      <span className="cdf-cm-paso-n" aria-hidden="true">{n}</span>
      <div>
        <h2 className="cdf-cm-paso-t">{titulo}</h2>
        <p className={`cdf-cm-paso-s${children ? "" : " mb-0"}`}>{texto}</p>
        {children}
      </div>
    </li>
  );
}

function Tarjeta({ id, icon, titulo, children }: { id: string; icon: string; titulo: string; children: ReactNode }) {
  return (
    <section className="cdf-card" aria-labelledby={id}>
      <h3 className="cdf-card-head mb-0" id={id}><i className={`fas ${icon}`} aria-hidden="true" />{titulo}</h3>
      <div className="cdf-card-body">{children}</div>
    </section>
  );
}

function UploadPage() {
  const [state] = useMainResource(`${API}subir/`, uploadValid);
  return renderMain(state, "Cargando formulario…", (data) => ({
    title: "Importar Expedientes desde CSV o XLSX", breadcrumb: <Migas actual="Importar Archivo" />,
    content: (
      <div className="container-fluid cdf-page cdf-cm">
        {ESTILOS}
        <UploadForm fields={data.fields} endpoint={`${API}subir/`} initial={data.messages} busyLabel submit={null} cancel={data.list_url}>
          {(controles) => (
            <Tarjeta id="exp-nuevo-lote" icon="fa-file-upload" titulo="Nuevo lote de expedientes">
              <ol className="cdf-cm-pasos">
                <Paso n={1} titulo="Descargue la planilla" texto="Tiene las columnas que lleva el archivo. Complete una fila por comedor.">
                  <a className="cdf-btn cdf-btn--gold" href="/importarexpedientes/plantilla/"><i className="fas fa-download" aria-hidden="true" />Descargar planilla</a>
                </Paso>
                <Paso n={2} titulo="Suba el archivo" texto="Indique el tipo de lote y elija el archivo: se valida cada fila.">{controles}</Paso>
                <Paso n={3} titulo="Revise y complete" texto="En el detalle del lote revise las filas con error y confirme con «Completar importación»." />
              </ol>
            </Tarjeta>
          )}
        </UploadForm>
      </div>
    ),
  }));
}

function DatesPage({ id }: { id: string }) {
  const [state] = useMainResource(`${API}${id}/fechas-acreditacion/`, datesValid);
  return renderMain(state, "Cargando formulario…", (data) => ({
    title: "Actualizar fechas de acreditación", breadcrumb: <Migas actual="Fechas de acreditación" />,
    content: (
      <div className="container-fluid cdf-page cdf-cm">
        {ESTILOS}
        <UploadForm fields={data.fields} endpoint={`${API}${id}/fechas-acreditacion/`} initial={data.messages}
          submit={<><i className="fas fa-calendar-check" aria-hidden="true" />Actualizar fechas</>} cancel={`/importarexpedientes/${id}/`}>
          {(controles) => (
            <Tarjeta id="exp-fechas" icon="fa-calendar-check" titulo="Actualizar fechas de acreditación">
              <ol className="cdf-cm-pasos exp-pasos--2">
                <Paso n={1} titulo="Prepare el archivo" texto={<>
                  El archivo debe ser CSV o XLSX y contener las columnas <strong>ID</strong> y{" "}
                  <strong>Fecha de Acreditación</strong>. La fecha debe cargarse con
                  formato <strong>DD/MM/AAAA</strong>. Todas las filas deben informar la
                  misma fecha; solo se actualizarán los expedientes de los comedores
                  informados en el archivo.
                </>} />
                <Paso n={2} titulo="Suba el archivo" texto="Se actualiza la fecha de acreditación de los expedientes del lote.">{controles}</Paso>
              </ol>
            </Tarjeta>
          )}
        </UploadForm>
      </div>
    ),
  }));
}

type Params = { kind: "list" | "detail" | "upload" | "dates"; id: string };
const DETAIL = /^\/importarexpedientes\/([0-9]+)\/(fechas-acreditacion\/)?$/;

export const importarExpedientesRoute: RouteDefinition<Params> = {
  name: "comedores-importar-expedientes",
  match(pathname) {
    if (pathname === LIST) return { kind: "list", id: "" };
    if (pathname === "/importarexpedientes/upload") return { kind: "upload", id: "" };
    const found = DETAIL.exec(pathname);
    return found ? { kind: found[2] ? "dates" : "detail", id: found[1] } : null;
  },
  render({ kind, id }) {
    if (kind === "list") return <ListPage key="list" />;
    if (kind === "upload") return <UploadPage key="upload" />;
    if (kind === "dates") return <DatesPage key={`dates:${id}`} id={id} />;
    return <DetailPage key={`detail:${id}`} id={id} />;
  },
};
