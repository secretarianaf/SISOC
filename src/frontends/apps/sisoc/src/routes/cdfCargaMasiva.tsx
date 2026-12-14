/* eslint-disable react-refresh/only-export-components -- the unit surface is this route module; its screens and validators live here with the route. */
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import { csrfToken, integer, internal, messagesValid, navigation, nullableText, record, renderCdf, text, useCdfPage, type CdfMessage, type CdfState } from "./cdfFrame";
import { NativeModal } from "./nativeParity";
import type { RouteDefinition } from "./types";

/**
 * Carga masiva de preinscriptos de Centro de Familia (#2939, rediseño #3024).
 *
 * Four screens over `/api/web/cdf/carga-masiva/` (history and upload, batch
 * preview, row edit, edit log). Every action stays the native one: the upload,
 * confirm, delete, undo, remove row and save row are form POSTs to the native
 * URLs (the redirect lands back on a React page with its Django message), the
 * downloads are native GETs and the RENAPER check posts to the native JSON
 * endpoint, as `carga_masiva_renaper.js` did.
 */
const API = "web/cdf/carga-masiva/";
// Versioned so a browser never keeps a copy of cdf.css without the `.cdf-cm` rules.
const STYLESHEET = <link rel="stylesheet" href="/static/custom/css/cdf.css?v=3024-7" />;

type Estado = "pendiente" | "confirmado" | "deshecho";
type EstadoFila = "valida" | "advertencia" | "error";
type Motivo = { columna: string; mensaje: string };
type Paginado = { page: number; pages: number; count: number; has_next: boolean; has_previous: boolean };

type LoteUrls = { detail: string; archivo: string; ediciones: string; eliminar: string | null; comprobante: string | null };
export type Lote = {
  id: number; nombre_archivo: string; estado: Estado; estado_display: string; fecha_subida: string; subido_por: string;
  fecha_confirmacion: string | null; confirmado_por: string | null; fecha_deshecho: string | null; deshecho_por: string | null;
  total_filas: number; total_validas: number; total_advertencias: number; total_errores: number; urls: LoteUrls;
};
export type ListData = Paginado & {
  max_filas: number; max_mb: number; dias_retencion: number; results: Lote[];
  urls: { list: string; plantilla: string; subir: string; beneficiarios: string }; messages: CdfMessage[];
};
type Fila = {
  id: number; numero_fila: number; estado: EstadoFila; quitada: boolean; preinscripto: string; cuil: string; titular: string;
  titular_cuil: string; vinculo: string; errores: Motivo[]; advertencias: Motivo[]; resultado: { texto: string; url: string | null } | null;
  urls: { editar: string | null; quitar: string | null };
};
type Resumen = {
  preinscriptos_crear: number; preinscriptos_reactivar: number; titulares_crear: number; titulares_actualizar: number;
  titulares_reactivar: number; rechazadas: number;
};
export type DetailData = Lote & Paginado & {
  renaper_pendientes: number; total_quitadas: number; filtro_estado: string;
  filtros: { valor: string; etiqueta: string; cantidad: number }[]; filas: Fila[];
  puede_confirmar: boolean; motivo_no_confirmar: string | null; puede_deshacer: boolean; motivo_no_deshacer: string | null;
  resumen: Resumen | null;
  urls: LoteUrls & { list: string; errores: string | null; confirmar: string | null; deshacer: string | null; renaper: string | null };
  messages: CdfMessage[];
};
type Opcion = { valor: string; etiqueta: string };
type Campo = {
  clave: string; encabezado: string; obligatoria: boolean; descripcion: string; largo_maximo: number | null; valor: string;
  errores: string[]; advertencias: string[]; control: "texto" | "numero" | "email" | "fecha" | "select" | "multiple";
  opciones: Opcion[]; seleccionadas: string[]; no_reconocidas: string[]; sugerencias: string[];
};
export type FilaData = {
  id: number; numero_fila: number; estado: EstadoFila; preinscripto: string; cuil: string; otras_con_error: number;
  carga: { id: number; nombre_archivo: string };
  observaciones: { nivel: "error" | "advertencia"; columna: string; clave: string | null; mensaje: string }[];
  secciones: { grupo: "preinscripto" | "titular"; titulo: string; campos: Campo[] }[];
  urls: { guardar: string; quitar: string; detalle: string }; messages: CdfMessage[];
};
type FilaRedirect = { redirect: string; messages?: undefined };
export type EdicionesData = Paginado & {
  id: number; nombre_archivo: string;
  results: { fecha: string; usuario: string; numero_fila: number; columna: string; valor_anterior: string; valor_nuevo: string }[];
  urls: { detalle: string }; messages: CdfMessage[];
};

// --- Validators ---------------------------------------------------------------

const ints = (v: Record<string, unknown>, keys: string[]) => keys.every((k) => integer(v[k]));
const nullableInternal = (v: unknown) => v === null || internal(v);
const paginado = (v: Record<string, unknown>) => ints(v, ["page", "pages", "count"]) && typeof v.has_next === "boolean" && typeof v.has_previous === "boolean";
const motivos = (v: unknown) => Array.isArray(v) && v.every((m) => record(m) && text(m.columna) && text(m.mensaje));
const textos = (v: unknown) => Array.isArray(v) && v.every(text);

function loteValid(v: unknown): v is Lote {
  if (!record(v) || !record(v.urls)) return false;
  const u = v.urls;
  return integer(v.id) && text(v.nombre_archivo) && ["pendiente", "confirmado", "deshecho"].includes(v.estado as string) &&
    text(v.estado_display) && text(v.fecha_subida) && text(v.subido_por) &&
    [v.fecha_confirmacion, v.confirmado_por, v.fecha_deshecho, v.deshecho_por].every(nullableText) &&
    ints(v, ["total_filas", "total_validas", "total_advertencias", "total_errores"]) &&
    internal(u.detail) && internal(u.archivo) && internal(u.ediciones) && nullableInternal(u.eliminar) && nullableInternal(u.comprobante);
}

export function listValid(v: unknown): v is ListData {
  if (!record(v) || !record(v.urls)) return false;
  const u = v.urls;
  return paginado(v) && ints(v, ["max_filas", "max_mb", "dias_retencion"]) && Array.isArray(v.results) && v.results.every(loteValid) &&
    ["list", "plantilla", "subir", "beneficiarios"].every((k) => internal(u[k])) && messagesValid(v.messages);
}

function filaValid(v: unknown): v is Fila {
  if (!record(v) || !record(v.urls)) return false;
  const r = v.resultado;
  return integer(v.id) && integer(v.numero_fila) && ["valida", "advertencia", "error"].includes(v.estado as string) &&
    typeof v.quitada === "boolean" && ["preinscripto", "cuil", "titular", "titular_cuil", "vinculo"].every((k) => text(v[k])) &&
    motivos(v.errores) && motivos(v.advertencias) && (r === null || (record(r) && text(r.texto) && nullableInternal(r.url))) &&
    nullableInternal(v.urls.editar) && nullableInternal(v.urls.quitar);
}

export function detailValid(v: unknown): v is DetailData {
  if (!loteValid(v) || !record(v.urls)) return false;
  const x = v as unknown as Record<string, unknown>;
  const u = v.urls as unknown as Record<string, unknown>;
  const resumen = x.resumen;
  return paginado(x) && ints(x, ["renaper_pendientes", "total_quitadas"]) && text(x.filtro_estado) &&
    Array.isArray(x.filtros) && x.filtros.every((f) => record(f) && text(f.valor) && text(f.etiqueta) && integer(f.cantidad)) &&
    Array.isArray(x.filas) && x.filas.every(filaValid) && typeof x.puede_confirmar === "boolean" && typeof x.puede_deshacer === "boolean" &&
    nullableText(x.motivo_no_confirmar) && nullableText(x.motivo_no_deshacer) &&
    (resumen === null || (record(resumen) && ints(resumen, ["preinscriptos_crear", "preinscriptos_reactivar", "titulares_crear",
      "titulares_actualizar", "titulares_reactivar", "rechazadas"]))) &&
    internal(u.list) && ["errores", "confirmar", "deshacer", "renaper"].every((k) => nullableInternal(u[k])) && messagesValid(x.messages);
}

const CONTROLES = ["texto", "numero", "email", "fecha", "select", "multiple"];
function campoValid(v: unknown): v is Campo {
  return record(v) && text(v.clave) && text(v.encabezado) && typeof v.obligatoria === "boolean" && text(v.descripcion) &&
    (v.largo_maximo === null || integer(v.largo_maximo)) && text(v.valor) && textos(v.errores) && textos(v.advertencias) &&
    CONTROLES.includes(v.control as string) && Array.isArray(v.opciones) && v.opciones.every((o) => record(o) && text(o.valor) && text(o.etiqueta)) &&
    textos(v.seleccionadas) && textos(v.no_reconocidas) && textos(v.sugerencias);
}

export function filaPageValid(v: unknown): v is FilaData | FilaRedirect {
  if (!record(v)) return false;
  if ("redirect" in v) return internal(v.redirect);
  if (!record(v.carga) || !record(v.urls)) return false;
  return integer(v.id) && integer(v.numero_fila) && text(v.estado) && text(v.preinscripto) && text(v.cuil) && integer(v.otras_con_error) &&
    integer(v.carga.id) && text(v.carga.nombre_archivo) &&
    Array.isArray(v.observaciones) && v.observaciones.every((o) => record(o) && ["error", "advertencia"].includes(o.nivel as string) &&
      text(o.columna) && nullableText(o.clave) && text(o.mensaje)) &&
    Array.isArray(v.secciones) && v.secciones.every((s) => record(s) && ["preinscripto", "titular"].includes(s.grupo as string) &&
      text(s.titulo) && Array.isArray(s.campos) && s.campos.every(campoValid)) &&
    ["guardar", "quitar", "detalle"].every((k) => internal((v.urls as Record<string, unknown>)[k])) && messagesValid(v.messages);
}

export function edicionesValid(v: unknown): v is EdicionesData {
  if (!record(v) || !record(v.urls)) return false;
  return paginado(v) && integer(v.id) && text(v.nombre_archivo) && Array.isArray(v.results) &&
    v.results.every((e) => record(e) && ["fecha", "usuario", "columna", "valor_anterior", "valor_nuevo"].every((k) => text(e[k])) && integer(e.numero_fila)) &&
    internal(v.urls.detalle) && messagesValid(v.messages);
}

// --- Shared pieces --------------------------------------------------------------

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function CsrfInput() {
  return <input type="hidden" name="csrfmiddlewaretoken" value={csrfToken()} />;
}

const ESTADO_PILL: Record<Estado, string> = { pendiente: "cdf-pill--gold", confirmado: "cdf-pill--success", deshecho: "cdf-pill--muted" };
function EstadoLote({ lote }: { lote: Pick<Lote, "estado" | "estado_display"> }) {
  return <span className={`cdf-pill ${ESTADO_PILL[lote.estado]}`}>{lote.estado_display}</span>;
}

function EstadoFilaPill({ fila, pendiente }: { fila: Pick<Fila, "estado" | "quitada">; pendiente: boolean }) {
  if (fila.quitada) return <span className="cdf-pill cdf-pill--muted">Quitada</span>;
  if (fila.estado === "error") return <span className="cdf-pill cdf-pill--danger"><i className="fas fa-times-circle" aria-hidden="true" />{pendiente ? "Con error" : "Rechazada"}</span>;
  if (fila.estado === "advertencia") return <span className="cdf-pill cdf-pill--gold"><i className="fas fa-exclamation-triangle" aria-hidden="true" />Con advertencias</span>;
  return <span className="cdf-pill cdf-pill--success"><i className="fas fa-check-circle" aria-hidden="true" />Válida</span>;
}

/** Counts of a batch as colored chips (all rows, valid, warnings, errors). */
function Conteo({ lote }: { lote: Pick<Lote, "total_filas" | "total_validas" | "total_advertencias" | "total_errores"> }) {
  return (
    <span className="cdf-cm-conteo">
      <span className="cdf-cm-chip" title="Filas del archivo">{plural(lote.total_filas, "fila", "filas")}</span>
      <span className="cdf-cm-chip cdf-cm-chip--ok" title="Válidas"><i className="fas fa-check" aria-hidden="true" /><span className="visually-hidden">Válidas: </span>{lote.total_validas}</span>
      <span className="cdf-cm-chip cdf-cm-chip--warn" title="Con advertencias"><i className="fas fa-exclamation-triangle" aria-hidden="true" /><span className="visually-hidden">Con advertencias: </span>{lote.total_advertencias}</span>
      <span className="cdf-cm-chip cdf-cm-chip--error" title="Con error"><i className="fas fa-times" aria-hidden="true" /><span className="visually-hidden">Con error: </span>{lote.total_errores}</span>
    </span>
  );
}

/** A small "more actions" menu: closes on Escape, outside click or choosing an item. */
function MasAcciones({ label = "Más acciones", children }: { label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="cdf-cm-menu" ref={root}>
      <button type="button" className="cdf-btn cdf-cm-btn-ghost" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i className="fas fa-ellipsis-h" aria-hidden="true" />{label}
      </button>
      {open && <div className="cdf-cm-menu-list" onClick={() => setOpen(false)}>{children}</div>}
    </div>
  );
}

type Confirmacion = { titulo: string; texto: ReactNode; url: string; boton: string; peligro?: boolean };

/** Confirmation dialog that submits a native POST form (the redirect brings the message). */
function ConfirmarPost({ pedido, cerrar }: { pedido: Confirmacion; cerrar: () => void }) {
  const [enviando, setEnviando] = useState(false);
  return (
    <NativeModal id="cdf-cm-confirmar" title={pedido.titulo} close={cerrar} busy={enviando}>
      <form method="post" action={pedido.url} className="modal-content cdf-cm-modal" onSubmit={() => setEnviando(true)}>
        <CsrfInput />
        <div className="modal-header">
          <h5 className="modal-title">{pedido.titulo}</h5>
          <button type="button" className="btn-close btn-close-white" aria-label="Cerrar" onClick={cerrar} disabled={enviando} />
        </div>
        <div className="modal-body">{pedido.texto}</div>
        <div className="modal-footer">
          <button type="button" className="cdf-btn" onClick={cerrar} disabled={enviando}>Cancelar</button>
          <button type="submit" className={`cdf-btn ${pedido.peligro ? "cdf-btn--danger" : "cdf-btn--primary"}`} disabled={enviando}>
            {enviando ? "Procesando…" : pedido.boton}
          </button>
        </div>
      </form>
    </NativeModal>
  );
}

function Paginas({ data, query = {} }: { data: Paginado; query?: Record<string, string> }) {
  if (data.pages <= 1) return null;
  const href = (page: number) => `?${new URLSearchParams({ ...query, page: String(page) }).toString()}`;
  return (
    <nav className="cdf-card-foot" aria-label="Paginación">
      <ul className="pagination">
        {data.has_previous && <li className="page-item"><a className="page-link" href={href(data.page - 1)}>Anterior</a></li>}
        <li className="page-item active" aria-current="page"><span className="page-link">Página {data.page} de {data.pages}</span></li>
        {data.has_next && <li className="page-item"><a className="page-link" href={href(data.page + 1)}>Siguiente</a></li>}
      </ul>
    </nav>
  );
}

const breadcrumb = (items: { text: string; url?: string }[]) => (
  <ol className="breadcrumb float-sm-right">
    {items.map((item) => (
      <li key={item.text} className={`breadcrumb-item${item.url ? "" : " active"}`}>{item.url ? <a href={item.url}>{item.text}</a> : item.text}</li>
    ))}
  </ol>
);
const BENEFICIARIOS = "/centrodefamilia/beneficiarios/beneficiarios/";
const HISTORIAL = "/centrodefamilia/beneficiarios/carga-masiva/";

// --- History and upload -----------------------------------------------------------

function Subida({ data }: { data: ListData }) {
  const input = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  function elegir(file: File | null) {
    setArchivo(file);
    if (!file) { setError(null); return; }
    if (!file.name.toLowerCase().endsWith(".xlsx")) setError("El archivo tiene que ser la plantilla en formato .xlsx.");
    else if (file.size > data.max_mb * 1024 * 1024) setError(`El archivo supera los ${data.max_mb} MB.`);
    else setError(null);
  }
  function soltar(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setArrastrando(false);
    const files = e.dataTransfer.files;
    if (!files.length || !input.current) return;
    try { input.current.files = files; } catch { /* old browsers: the picker still works */ }
    elegir(files[0]);
  }
  const listo = !!archivo && !error && !enviando;
  return (
    <form method="post" action={data.urls.subir} encType="multipart/form-data" onSubmit={(e) => { if (!listo) e.preventDefault(); else setEnviando(true); }}>
      <CsrfInput />
      <label htmlFor="cdf-cm-archivo" className={`cdf-cm-drop${arrastrando ? " is-over" : ""}${error ? " is-invalid" : ""}${archivo && !error ? " is-ready" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }} onDragLeave={() => setArrastrando(false)} onDrop={soltar}>
        <input ref={input} id="cdf-cm-archivo" type="file" name="archivo" accept=".xlsx" className="visually-hidden"
          aria-describedby="cdf-cm-archivo-ayuda" onChange={(e) => elegir(e.target.files?.[0] ?? null)} />
        <i className={`fas ${archivo && !error ? "fa-file-excel" : "fa-cloud-upload-alt"}`} aria-hidden="true" />
        {archivo ? (
          <span className="cdf-cm-drop-t">{archivo.name} <span className="cdf-td-muted">({(archivo.size / 1024).toFixed(0)} KB)</span></span>
        ) : (
          <span className="cdf-cm-drop-t">Arrastre el archivo acá o <u>elíjalo desde su equipo</u></span>
        )}
        <span id="cdf-cm-archivo-ayuda" className="cdf-cm-drop-s">
          Solo la plantilla oficial (.xlsx), hasta {data.max_mb} MB y {data.max_filas} filas con datos.
        </span>
      </label>
      {error && <p className="cdf-cm-field-error" role="alert"><i className="fas fa-times-circle" aria-hidden="true" />{error}</p>}
      <div className="cdf-actions mt-3">
        <button type="submit" className="cdf-btn cdf-btn--primary" disabled={!listo}>
          <i className={`fas ${enviando ? "fa-spinner fa-spin" : "fa-check-double"}`} aria-hidden="true" />{enviando ? "Subiendo y validando…" : "Subir y validar"}
        </button>
        {archivo && !enviando && <button type="button" className="cdf-btn" onClick={() => { if (input.current) input.current.value = ""; elegir(null); }}>Quitar archivo</button>}
      </div>
    </form>
  );
}

export function ListContent({ data }: { data: ListData }) {
  const [pedido, setPedido] = useState<Confirmacion | null>(null);
  return (
    <>
      {STYLESHEET}
      <div className="container-fluid cdf-page cdf-cm">
        <section className="cdf-card" aria-labelledby="cdf-cm-nueva">
          <div className="cdf-card-head" id="cdf-cm-nueva"><i className="fas fa-file-upload" aria-hidden="true" />Nueva carga</div>
          <div className="cdf-card-body">
            <ol className="cdf-cm-pasos">
              <li className="cdf-cm-paso">
                <span className="cdf-cm-paso-n" aria-hidden="true">1</span>
                <div>
                  <h2 className="cdf-cm-paso-t">Descargue la plantilla</h2>
                  <p className="cdf-cm-paso-s">Complete una fila por preinscripto, con los datos de su titular.</p>
                  <a className="cdf-btn cdf-btn--gold" href={data.urls.plantilla}><i className="fas fa-download" aria-hidden="true" />Descargar plantilla (.xlsx)</a>
                </div>
              </li>
              <li className="cdf-cm-paso">
                <span className="cdf-cm-paso-n" aria-hidden="true">2</span>
                <div className="cdf-cm-paso-main">
                  <h2 className="cdf-cm-paso-t">Suba el archivo completo</h2>
                  <p className="cdf-cm-paso-s">Se valida cada fila y se verifica con RENAPER.</p>
                  <Subida data={data} />
                </div>
              </li>
              <li className="cdf-cm-paso">
                <span className="cdf-cm-paso-n" aria-hidden="true">3</span>
                <div>
                  <h2 className="cdf-cm-paso-t">Revise y confirme</h2>
                  <p className="cdf-cm-paso-s">
                    Corrija o quite las filas con error y confirme la carga. Los lotes sin confirmar se eliminan a los {data.dias_retencion} días.
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </section>
        <section className="cdf-card" aria-labelledby="cdf-cm-historial">
          <div className="cdf-card-head" id="cdf-cm-historial">
            <i className="fas fa-history" aria-hidden="true" />Historial de lotes
            {data.count > 0 && <span className="cdf-head-tools cdf-cm-head-count">{plural(data.count, "lote", "lotes")}</span>}
          </div>
          {data.results.length === 0 ? (
            <div className="cdf-empty">
              <i className="fas fa-inbox" aria-hidden="true" />
              <p className="cdf-empty-t">Todavía no se subió ningún lote</p>
              <p className="cdf-empty-s">Cuando suba un archivo, va a aparecer acá para revisarlo y confirmarlo.</p>
            </div>
          ) : (
            <div className="cdf-card-body--flush cdf-tbl-scroll">
              <table className="cdf-table">
                <thead>
                  <tr><th>Archivo</th><th>Estado</th><th>Resultado de la validación</th><th>Confirmación</th><th className="text-end">Acciones</th></tr>
                </thead>
                <tbody>
                  {data.results.map((lote) => (
                    <tr key={lote.id}>
                      <td>
                        <a href={lote.urls.detail}>{lote.nombre_archivo}</a>
                        <div className="cdf-td-muted small">Subido el {lote.fecha_subida} por {lote.subido_por}</div>
                      </td>
                      <td><EstadoLote lote={lote} /></td>
                      <td><Conteo lote={lote} /></td>
                      <td>
                        {lote.fecha_confirmacion
                          ? <>{lote.fecha_confirmacion}<div className="cdf-td-muted small">por {lote.confirmado_por}</div></>
                          : <span className="cdf-td-muted">Sin confirmar</span>}
                      </td>
                      <td>
                        <div className="cdf-actions justify-content-end flex-nowrap">
                          <a className={`cdf-btn${lote.estado === "pendiente" ? " cdf-btn--primary" : ""}`} href={lote.urls.detail}>
                            {lote.estado === "pendiente" ? <><i className="fas fa-search" aria-hidden="true" />Revisar</> : <><i className="fas fa-eye" aria-hidden="true" />Ver lote</>}
                          </a>
                          <MasAcciones label="Más">
                            {lote.urls.comprobante && <a href={lote.urls.comprobante}><i className="fas fa-file-download" aria-hidden="true" />Comprobante</a>}
                            <a href={lote.urls.archivo}><i className="fas fa-file-excel" aria-hidden="true" />Archivo original</a>
                            <a href={lote.urls.ediciones}><i className="fas fa-pen" aria-hidden="true" />Ediciones</a>
                            {lote.urls.eliminar && (
                              <button type="button" className="is-danger" onClick={() => setPedido({
                                titulo: "Eliminar lote", url: lote.urls.eliminar as string, boton: "Eliminar", peligro: true,
                                texto: <p className="mb-0">¿Eliminar el lote «{lote.nombre_archivo}»? Se borran sus filas, ediciones y el archivo original. No se puede deshacer.</p>,
                              })}><i className="fas fa-trash" aria-hidden="true" />Eliminar</button>
                            )}
                          </MasAcciones>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Paginas data={data} />
        </section>
        {pedido && <ConfirmarPost pedido={pedido} cerrar={() => setPedido(null)} />}
      </div>
    </>
  );
}

function ListPage() {
  const state = useCdfPage(`${API}${window.location.search}`, listValid);
  return renderCdf(state, (data) => ({
    title: "Carga masiva de preinscriptos",
    heading: "Carga masiva de preinscriptos",
    breadcrumb: breadcrumb([{ text: "Preinscriptos", url: BENEFICIARIOS }, { text: "Carga masiva" }]),
    backHref: data.urls.beneficiarios,
    content: <ListContent data={data} />,
  }));
}

// --- Batch preview ------------------------------------------------------------------

/** Port of `carga_masiva_renaper.js`: one batch per request until nothing is pending, then reload. */
function Renaper({ url, total }: { url: string; total: number }) {
  const [hechas, setHechas] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let cancelado = false;
    void (async () => {
      setError(null);
      try {
        for (;;) {
          const respuesta = await fetch(url, { method: "POST", headers: { "X-CSRFToken": csrfToken() }, credentials: "same-origin" });
          if (cancelado) return;
          if (!respuesta.ok) { setError("No se pudo continuar la verificación. Recargue la página."); return; }
          const avance = await respuesta.json() as { pendientes: number; consultadas: number; fallas: number };
          if (cancelado) return;
          setHechas(Math.max(total - avance.pendientes, 0));
          if (avance.pendientes === 0) { navigation.assign(window.location.pathname + window.location.search); return; }
          if (avance.consultadas === avance.fallas) { setError("RENAPER no está respondiendo. Puede reintentar en unos minutos."); return; }
        }
      } catch {
        if (!cancelado) setError("Se perdió la conexión durante la verificación. Puede reintentar.");
      }
    })();
    return () => { cancelado = true; };
  }, [url, total, intento]);
  const porcentaje = Math.round((hechas / total) * 100);
  if (error) {
    return (
      <Aviso tono="warn" icono="fa-exclamation-triangle" titulo="La verificación con RENAPER se detuvo" role="status"
        accion={<button type="button" className="cdf-btn cdf-cm-btn-sm" onClick={() => setIntento((n) => n + 1)}><i className="fas fa-redo" aria-hidden="true" />Reintentar</button>}>
        {error}
      </Aviso>
    );
  }
  return (
    <Aviso tono="info" icono="fa-sync-alt fa-spin" titulo={`Verificando con RENAPER: ${hechas} de ${plural(total, "persona", "personas")}`} role="status">
      Puede seguir revisando el lote; para confirmar hay que esperar a que termine.
      <span className="progress cdf-cm-progress" role="progressbar" aria-label="Avance de la verificación con RENAPER" aria-valuenow={porcentaje} aria-valuemin={0} aria-valuemax={100}>
        <span className="progress-bar progress-bar-striped progress-bar-animated" style={{ width: `${porcentaje}%` }} />
      </span>
    </Aviso>
  );
}

/** One compact status line: colored edge, icon, short title and an optional action. */
function Aviso({ tono, icono, titulo, children, accion, role = "note" }: {
  tono: "info" | "ok" | "warn" | "error" | "muted"; icono: string; titulo: string; children?: ReactNode; accion?: ReactNode; role?: "note" | "status";
}) {
  return (
    <div className={`cdf-cm-aviso is-${tono}`} role={role}>
      <span className="cdf-cm-aviso-i"><i className={`fas ${icono}`} aria-hidden="true" /></span>
      <div className="cdf-cm-aviso-body"><strong>{titulo}</strong>{children && <div className="cdf-cm-aviso-t">{children}</div>}</div>
      {accion}
    </div>
  );
}

function MotivosFila({ fila }: { fila: Fila }) {
  if (!fila.errores.length && !fila.advertencias.length) return <span className="cdf-td-muted">—</span>;
  return (
    <ul className="cdf-cm-motivos">
      {fila.errores.map((m, i) => (
        <li key={`e${i}`} className="is-error"><i className="fas fa-times-circle" aria-hidden="true" /><span className="visually-hidden">Error: </span><strong>{m.columna}:</strong> {m.mensaje}</li>
      ))}
      {fila.advertencias.map((m, i) => (
        <li key={`a${i}`} className="is-warn"><i className="fas fa-exclamation-triangle" aria-hidden="true" /><span className="visually-hidden">Advertencia: </span><strong>{m.columna}:</strong> {m.mensaje}</li>
      ))}
    </ul>
  );
}

const FILTRO_ETIQUETA: Record<string, string> = { valida: "Válidas", advertencia: "Con advertencias", error: "Con error", quitada: "Quitadas" };

function Guia({ data }: { data: DetailData }) {
  if (data.estado === "pendiente") {
    const n = data.total_errores;
    if (n > 0) {
      return (
        <Aviso tono="error" icono="fa-times-circle" titulo={`${plural(n, "fila tiene error", "filas tienen error")}`}
          accion={data.filtro_estado !== "error" ? <a className="cdf-btn cdf-cm-btn-sm" href="?estado=error">Ver filas con error</a> : undefined}>
          Corríjala{n === 1 ? "" : "s"} o quítela{n === 1 ? "" : "s"} antes de confirmar. Si confirma igual, {n === 1 ? "esa fila se rechaza" : "esas filas se rechazan"} y no se carga{n === 1 ? "" : "n"}.
        </Aviso>
      );
    }
    if (data.puede_confirmar) {
      return <Aviso tono="ok" icono="fa-check-circle" titulo="El lote está listo">Revise las filas y confirme la carga cuando esté conforme.</Aviso>;
    }
    return null;
  }
  if (data.estado === "confirmado" && data.motivo_no_deshacer) {
    return <Aviso tono="muted" icono="fa-info-circle" titulo="No se puede deshacer">{data.motivo_no_deshacer}</Aviso>;
  }
  return null;
}

function ResumenConfirmacion({ resumen }: { resumen: Resumen }) {
  const items: [string, number][] = [
    ["Preinscriptos a crear", resumen.preinscriptos_crear], ["Preinscriptos a reactivar", resumen.preinscriptos_reactivar],
    ["Titulares a crear", resumen.titulares_crear], ["Titulares a actualizar", resumen.titulares_actualizar], ["Titulares a reactivar", resumen.titulares_reactivar],
  ];
  return (
    <>
      <p>Se van a cargar las filas sin error:</p>
      <dl className="cdf-cm-resumen">
        {items.map(([etiqueta, valor]) => <div key={etiqueta}><dt>{etiqueta}</dt><dd>{valor}</dd></div>)}
      </dl>
      {resumen.rechazadas > 0 && (
        <p className="cdf-cm-field-error">
          <i className="fas fa-times-circle" aria-hidden="true" />
          Se {resumen.rechazadas === 1 ? "rechaza 1 fila" : `rechazan ${resumen.rechazadas} filas`} con error: no se carga{resumen.rechazadas === 1 ? "" : "n"} y figura{resumen.rechazadas === 1 ? "" : "n"} en el comprobante.
        </p>
      )}
      <p className="mb-0 cdf-td-muted small">Solo se puede deshacer el último lote cargado, mientras nadie modifique sus preinscriptos.</p>
    </>
  );
}

export function DetailContent({ data }: { data: DetailData }) {
  const [pedido, setPedido] = useState<Confirmacion | null>(null);
  const pendiente = data.estado === "pendiente";
  const filtro = data.filtro_estado;
  const query: Record<string, string> = filtro ? { estado: filtro } : {};
  const tarjetas = [{ valor: "", etiqueta: "Todas", cantidad: data.total_filas }, ...data.filtros
    .filter((f) => f.valor !== "quitada" || f.cantidad > 0)
    .map((f) => ({ ...f, etiqueta: FILTRO_ETIQUETA[f.valor] ?? f.etiqueta }))];
  return (
    <>
      {STYLESHEET}
      <div className="container-fluid cdf-page cdf-cm">
        <div className="cdf-hero">
          <div className="cdf-hero-block">
            <h1 className="cdf-cm-archivo">{data.nombre_archivo}</h1>
            <p className="cdf-hero-sub">
              <EstadoLote lote={data} />
              <span><i className="fas fa-upload" aria-hidden="true" />Subido el {data.fecha_subida} por {data.subido_por}</span>
              {data.fecha_confirmacion && <span><i className="fas fa-check" aria-hidden="true" />Confirmado el {data.fecha_confirmacion} por {data.confirmado_por}</span>}
              {data.fecha_deshecho && <span><i className="fas fa-undo" aria-hidden="true" />Deshecho el {data.fecha_deshecho} por {data.deshecho_por}</span>}
            </p>
          </div>
          <div className="cdf-hero-side">
            <MasAcciones>
              <a href={data.urls.archivo}><i className="fas fa-file-excel" aria-hidden="true" />Archivo original</a>
              <a href={data.urls.ediciones}><i className="fas fa-pen" aria-hidden="true" />Ediciones</a>
              {data.urls.errores && <a href={data.urls.errores}><i className="fas fa-file-download" aria-hidden="true" />Descargar filas con error</a>}
              {data.urls.eliminar && (
                <button type="button" className="is-danger" onClick={() => setPedido({
                  titulo: "Eliminar lote", url: data.urls.eliminar as string, boton: "Eliminar", peligro: true,
                  texto: <p className="mb-0">¿Eliminar el lote «{data.nombre_archivo}»? Se borran sus filas, ediciones y el archivo original. No se puede deshacer.</p>,
                })}><i className="fas fa-trash" aria-hidden="true" />Eliminar lote</button>
              )}
            </MasAcciones>
            {data.urls.comprobante && <a className="cdf-btn cdf-btn--success" href={data.urls.comprobante}><i className="fas fa-file-download" aria-hidden="true" />Descargar comprobante</a>}
            {data.urls.deshacer && (
              <button type="button" className="cdf-btn cdf-btn--danger" disabled={!data.puede_deshacer} aria-describedby={data.puede_deshacer ? undefined : "cdf-cm-motivo"}
                onClick={() => setPedido({
                  titulo: "Deshacer carga", url: data.urls.deshacer as string, boton: "Deshacer carga", peligro: true,
                  texto: <p className="mb-0">¿Deshacer la carga? Se borran los preinscriptos y titulares que creó y se restauran los que reactivó o actualizó.</p>,
                })}><i className="fas fa-undo" aria-hidden="true" />Deshacer carga</button>
            )}
            {data.urls.confirmar && (
              <div className="cdf-cm-principal">
                <button type="button" className="cdf-btn cdf-btn--gold cdf-cm-btn-lg" disabled={!data.puede_confirmar}
                  aria-describedby={data.motivo_no_confirmar ? "cdf-cm-motivo" : undefined}
                  onClick={() => data.resumen && setPedido({ titulo: "Confirmar carga", url: data.urls.confirmar as string, boton: "Confirmar carga", texto: <ResumenConfirmacion resumen={data.resumen} /> })}>
                  <i className="fas fa-check" aria-hidden="true" />Confirmar carga
                </button>
                {data.motivo_no_confirmar && <span id="cdf-cm-motivo" className="cdf-cm-motivo">{data.motivo_no_confirmar}</span>}
              </div>
            )}
          </div>
        </div>
        <div className="cdf-cm-avisos">
          {pendiente && data.renaper_pendientes > 0 && data.urls.renaper && <Renaper url={data.urls.renaper} total={data.renaper_pendientes} />}
          <Guia data={data} />
        </div>
        <section className="cdf-card" aria-labelledby="cdf-cm-filas">
          <div className="cdf-card-head" id="cdf-cm-filas">
            <i className="fas fa-list" aria-hidden="true" />Filas del lote
            <span className="cdf-head-tools cdf-cm-head-count">{plural(data.total_filas, "fila", "filas")}</span>
          </div>
          <nav aria-label="Filtrar filas por estado">
            <ul className="cdf-tabs cdf-cm-tabs">
              {tarjetas.map((t) => (
                <li key={t.valor} className="nav-item">
                  <a href={t.valor ? `?estado=${t.valor}` : "?"} className={`nav-link${filtro === t.valor ? " active" : ""}`} aria-current={filtro === t.valor ? "true" : undefined}>
                    {t.etiqueta}<span className={`cdf-cm-count is-${t.valor || "todas"}`}>{t.cantidad}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          {data.filas.length === 0 ? (
            <div className="cdf-empty">
              <i className="fas fa-filter" aria-hidden="true" />
              <p className="cdf-empty-t">No hay filas para este filtro</p>
            </div>
          ) : (
            <div className="cdf-card-body--flush cdf-tbl-scroll">
              <table className="cdf-table cdf-cm-tabla">
                <thead>
                  <tr>
                    <th>Fila</th><th>Estado</th><th>Preinscripto</th><th>Titular</th><th>Motivos</th>
                    <th className={pendiente ? "text-end" : ""}>{pendiente ? "Acciones" : "Resultado"}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.filas.map((fila) => (
                    <tr key={fila.id} className={fila.quitada ? "is-quitada" : ""}>
                      <td className="cdf-cm-num">{fila.numero_fila}</td>
                      <td><EstadoFilaPill fila={fila} pendiente={pendiente} /></td>
                      <td>{fila.preinscripto || <span className="cdf-td-muted">Sin nombre</span>}<div className="cdf-td-muted small">CUIL {fila.cuil || "—"}</div></td>
                      <td>
                        {fila.titular || <span className="cdf-td-muted">Sin nombre</span>}
                        <div className="cdf-td-muted small">CUIL {fila.titular_cuil || "—"}{fila.vinculo ? ` · ${fila.vinculo}` : ""}</div>
                      </td>
                      <td><MotivosFila fila={fila} /></td>
                      {pendiente ? (
                        <td>
                          {fila.urls.editar && fila.urls.quitar && (
                            <div className="cdf-actions justify-content-end flex-nowrap">
                              <a className={`cdf-btn${fila.estado === "error" ? " cdf-btn--primary" : ""}`} href={fila.urls.editar}>
                                <i className="fas fa-pen" aria-hidden="true" />{fila.estado === "error" ? "Corregir" : "Editar"}
                                <span className="visually-hidden"> fila {fila.numero_fila}</span>
                              </a>
                              <button type="button" className="cdf-btn cdf-btn--danger" onClick={() => setPedido({
                                titulo: `Quitar la fila ${fila.numero_fila}`, url: fila.urls.quitar as string, boton: "Quitar fila", peligro: true,
                                texto: <p className="mb-0">¿Quitar la fila {fila.numero_fila}{fila.preinscripto ? ` (${fila.preinscripto})` : ""} del lote? No se cargará.</p>,
                              })}>
                                <i className="fas fa-minus-circle" aria-hidden="true" />Quitar<span className="visually-hidden"> fila {fila.numero_fila}</span>
                              </button>
                            </div>
                          )}
                        </td>
                      ) : (
                        <td>{fila.resultado ? (fila.resultado.url ? <a href={fila.resultado.url}>{fila.resultado.texto}</a> : fila.resultado.texto) : <span className="cdf-td-muted">—</span>}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Paginas data={data} query={query} />
        </section>
        {pedido && <ConfirmarPost pedido={pedido} cerrar={() => setPedido(null)} />}
      </div>
    </>
  );
}

function DetailPage({ id }: { id: string }) {
  const state = useCdfPage(`${API}${id}/${window.location.search}`, detailValid);
  return renderCdf(state, (data) => ({
    title: "Lote de carga masiva",
    heading: "Lote de carga masiva",
    breadcrumb: breadcrumb([{ text: "Preinscriptos", url: BENEFICIARIOS }, { text: "Carga masiva", url: data.urls.list }, { text: "Lote" }]),
    backHref: data.urls.list,
    content: <DetailContent data={data} />,
  }));
}

// --- Row edit -------------------------------------------------------------------------

const INPUT_MODE = { numero: "numeric", email: "email", fecha: "numeric", texto: undefined } as const;

function Control({ campo, describedBy }: { campo: Campo; describedBy: string | undefined }) {
  const [valor, setValor] = useState(campo.valor);
  const [elegidas, setElegidas] = useState<string[]>(campo.seleccionadas);
  const [tocado, setTocado] = useState(false);
  const id = `campo-${campo.clave}`;
  const estado = campo.errores.length ? " is-invalid" : campo.advertencias.length ? " cdf-cm-warn" : "";
  const comunes = { id, "aria-describedby": describedBy, "aria-invalid": campo.errores.length ? true : undefined } as const;
  if (campo.control === "select") {
    return (
      <select {...comunes} name={campo.clave} className={`form-select${estado}`} value={valor} onChange={(e) => setValor(e.target.value)}>
        <option value="">{campo.obligatoria ? "Seleccione…" : "Sin dato"}</option>
        {campo.opciones.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
      </select>
    );
  }
  if (campo.control === "multiple") {
    const cambiar = (opcion: string, marcada: boolean) => {
      setTocado(true);
      setElegidas((actual) => (marcada ? [...actual, opcion] : actual.filter((x) => x !== opcion)));
    };
    // Untouched, the stored text is sent as is: saving never logs an edit nobody made.
    const enviado = tocado ? campo.opciones.map((o) => o.valor).filter((v) => elegidas.includes(v)).join(";") : campo.valor;
    return (
      <fieldset {...comunes} className={`cdf-cm-checks${estado}`} aria-labelledby={`${id}-label`}>
        <input type="hidden" name={campo.clave} value={enviado} />
        {campo.opciones.map((o) => (
          <label key={o.valor} className="cdf-mark">
            <input type="checkbox" className="cdf-check cdf-check--present" checked={elegidas.includes(o.valor)} onChange={(e) => cambiar(o.valor, e.target.checked)} />
            {o.etiqueta}
          </label>
        ))}
        {campo.no_reconocidas.length > 0 && !tocado && (
          <p className="cdf-cm-help w-100 mb-0">No reconocido en el archivo: {campo.no_reconocidas.join(", ")}. Se descarta al cambiar la selección.</p>
        )}
      </fieldset>
    );
  }
  const lista = campo.sugerencias.length ? `${id}-sugerencias` : undefined;
  return (
    <>
      <input {...comunes} type="text" name={campo.clave} className={`form-control${estado}`} value={valor} maxLength={500}
        inputMode={INPUT_MODE[campo.control]} placeholder={campo.control === "fecha" ? "dd/mm/aaaa" : undefined}
        autoComplete="off" list={lista} onChange={(e) => setValor(e.target.value)} />
      {lista && <datalist id={lista}>{campo.sugerencias.map((s) => <option key={s} value={s} />)}</datalist>}
    </>
  );
}

function CampoFila({ campo, modificado = false }: { campo: Campo; modificado?: boolean }) {
  const id = `campo-${campo.clave}`;
  const ayuda = campo.control === "fecha" ? "Formato dd/mm/aaaa." : campo.descripcion;
  const describe = [campo.errores.length && `${id}-errores`, campo.advertencias.length && `${id}-advertencias`, ayuda && `${id}-ayuda`].filter(Boolean).join(" ") || undefined;
  const ancho = campo.control === "multiple" || campo.clave.endsWith("domicilio") ? "col-12" : "col-md-6 col-xl-4";
  return (
    <div className={`${ancho} cdf-cm-campo${modificado ? " is-modificado" : ""}`}>
      <label htmlFor={id} id={`${id}-label`} className="form-label">
        {campo.encabezado}{campo.obligatoria && <span className="text-danger" aria-hidden="true"> *</span>}
        {campo.obligatoria && <span className="visually-hidden"> (obligatorio)</span>}
      </label>
      <Control campo={campo} describedBy={describe} />
      {campo.errores.length > 0 && (
        <div id={`${id}-errores`} className="cdf-cm-field-error">{campo.errores.map((m, i) => <span key={i}><i className="fas fa-times-circle" aria-hidden="true" />{m}</span>)}</div>
      )}
      {campo.advertencias.length > 0 && (
        <div id={`${id}-advertencias`} className="cdf-cm-field-warn">{campo.advertencias.map((m, i) => <span key={i}><i className="fas fa-exclamation-triangle" aria-hidden="true" />{m}</span>)}</div>
      )}
      {ayuda && <div id={`${id}-ayuda`} className="cdf-cm-help">{ayuda}</div>}
      {modificado && (
        <div className="cdf-cm-original"><i className="fas fa-pen" aria-hidden="true" />Modificado. En el archivo: {campo.valor ? <q>{campo.valor}</q> : "(vacío)"}</div>
      )}
    </div>
  );
}

function Observaciones({ items }: { items: FilaData["observaciones"] }) {
  return (
    <ul className="cdf-cm-obs-lista">
      {items.map((o, i) => (
        <li key={i}>
          {o.clave ? <button type="button" className="cdf-cm-link" onClick={() => irACampo(o.clave)}>{o.columna}</button> : <strong>{o.columna}</strong>}: {o.mensaje}
        </li>
      ))}
    </ul>
  );
}

function irACampo(clave: string | null) {
  if (!clave) return;
  const campo = document.getElementById(`campo-${clave}`);
  campo?.scrollIntoView({ behavior: "smooth", block: "center" });
  (campo?.matches("fieldset") ? campo.querySelector<HTMLElement>("input[type=checkbox]") : campo)?.focus({ preventScroll: true });
}

/** A section of the row that opens and closes; closed sections still submit their fields. */
function SeccionPlegable({ id, titulo, campos, abierta, modificados }: {
  id: string; titulo: string; campos: Campo[]; abierta: boolean; modificados: Set<string>;
}) {
  const [open, setOpen] = useState(abierta);
  const cambios = campos.filter((c) => modificados.has(c.clave)).length;
  const completos = campos.filter((c) => c.valor.trim()).length;
  return (
    <section className="cdf-card cdf-cm-seccion">
      <h3 className="cdf-cm-seccion-t">
        <button type="button" className="cdf-cm-seccion-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <i className={`fas fa-chevron-${open ? "down" : "right"}`} aria-hidden="true" />
          <span className="cdf-cm-seccion-nombre">{titulo}</span>
          <span className="cdf-cm-seccion-meta">
            {cambios > 0 && <span className="cdf-pill cdf-pill--gold">{plural(cambios, "cambio", "cambios")}</span>}
            <span className="cdf-td-muted">{completos} de {campos.length} con dato</span>
          </span>
        </button>
      </h3>
      <div id={id} className="cdf-card-body" hidden={!open}>
        <div className="row g-4">{campos.map((campo) => <CampoFila key={campo.clave} campo={campo} modificado={modificados.has(campo.clave)} />)}</div>
      </div>
    </section>
  );
}

export function FilaContent({ data }: { data: FilaData }) {
  const [enviando, setEnviando] = useState(false);
  const [pedido, setPedido] = useState<Confirmacion | null>(null);
  const [modificados, setModificados] = useState<Set<string>>(new Set());
  const form = useRef<HTMLFormElement>(null);
  const siguiente = useRef<HTMLInputElement>(null);
  const campos = data.secciones.flatMap((s) => s.campos);
  const originales = new Map(campos.map((c) => [c.clave, c.valor]));
  // Problem fields go first; every other field stays in its (closed) section, never twice.
  const aCorregir = campos.filter((c) => c.errores.length || c.advertencias.length)
    .sort((a, b) => Number(b.errores.length > 0) - Number(a.errores.length > 0));
  const claves = new Set(aCorregir.map((c) => c.clave));
  const sinCampo = data.observaciones.filter((o) => !o.clave || !claves.has(o.clave));
  const conErrores = aCorregir.filter((c) => c.errores.length).length;
  const grupos: { grupo: FilaData["secciones"][number]["grupo"]; titulo: string; icono: string }[] = [
    { grupo: "preinscripto", titulo: "Preinscripto", icono: "fa-child" },
    { grupo: "titular", titulo: "Titular", icono: "fa-user-friends" },
  ];

  /** Compares what the form would send with the stored row (after React applied the change). */
  function revisarCambios() {
    window.setTimeout(() => {
      if (!form.current) return;
      const enviados = new FormData(form.current);
      setModificados(new Set([...originales.keys()].filter((clave) => (enviados.get(clave) ?? "").toString().trim() !== (originales.get(clave) ?? "").trim())));
    }, 0);
  }
  /** The buttons are disabled while saving, so the browser drops the clicked button's own name/value. */
  function enviar(event: FormEvent<HTMLFormElement>) {
    const boton = (event.nativeEvent as SubmitEvent).submitter;
    if (siguiente.current) siguiente.current.disabled = !boton?.hasAttribute("data-siguiente");
    setEnviando(true);
  }
  const pendientes = modificados.size > 0 && !enviando;
  useEffect(() => {
    if (!pendientes) return;
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [pendientes]);

  return (
    <>
      {STYLESHEET}
      <div className="container-fluid cdf-page cdf-cm cdf-cm-edicion">
        <div className="cdf-hero">
          <div className="cdf-hero-block">
            <h1>Fila {data.numero_fila}{data.preinscripto ? ` · ${data.preinscripto}` : ""}</h1>
            <p className="cdf-hero-sub">
              <EstadoFilaPill fila={{ estado: data.estado, quitada: false }} pendiente />
              {data.cuil && <span><i className="fas fa-fingerprint" aria-hidden="true" />CUIL {data.cuil}</span>}
              <span><i className="fas fa-file-excel" aria-hidden="true" />{data.carga.nombre_archivo}</span>
            </p>
            <p className="cdf-cm-hero-nota">
              Al guardar, la fila se vuelve a validar junto con el resto del lote. Cada cambio queda registrado; el archivo original no se modifica.
            </p>
          </div>
        </div>
        {sinCampo.length > 0 && (
          <div className="cdf-cm-avisos">
            <Aviso tono={sinCampo.some((o) => o.nivel === "error") ? "error" : "warn"} icono="fa-exclamation-triangle" titulo="Observaciones de la fila">
              <Observaciones items={sinCampo} />
            </Aviso>
          </div>
        )}
        <form ref={form} method="post" action={data.urls.guardar} onSubmit={enviar} onChange={revisarCambios} onInput={revisarCambios}>
          <CsrfInput />
          <input ref={siguiente} type="hidden" name="siguiente" value="1" disabled />
          {aCorregir.length > 0 && (
            <section className="cdf-card cdf-cm-corregir" aria-labelledby="cdf-cm-corregir-t">
              <div className="cdf-card-head" id="cdf-cm-corregir-t">
                <i className="fas fa-wrench" aria-hidden="true" />Campos a corregir
                <span className="cdf-head-tools">
                  {conErrores > 0 && <span className="cdf-pill cdf-pill--danger">{plural(conErrores, "error", "errores")}</span>}
                  {aCorregir.length - conErrores > 0 && <span className="cdf-pill cdf-pill--gold">{plural(aCorregir.length - conErrores, "advertencia", "advertencias")}</span>}
                </span>
              </div>
              <div className="cdf-card-body">
                <p className="cdf-cm-leyenda">
                  <span className="is-error"><i className="fas fa-times-circle" aria-hidden="true" />Error: impide cargar la fila.</span>
                  <span className="is-warn"><i className="fas fa-exclamation-triangle" aria-hidden="true" />Advertencia: la fila se carga sin ese dato.</span>
                </p>
                <div className="row g-4">{aCorregir.map((campo) => <CampoFila key={campo.clave} campo={campo} modificado={modificados.has(campo.clave)} />)}</div>
              </div>
            </section>
          )}
          <div className="cdf-cm-resto">
            <h2 className="cdf-cm-resto-t">{aCorregir.length ? "Resto de los datos de la fila" : "Datos de la fila"}</h2>
            {aCorregir.length > 0 && <p className="cdf-cm-help mb-3">No tienen observaciones. Ábralos solo si necesita cambiar algo.</p>}
            {grupos.map(({ grupo, titulo, icono }) => (
              <div key={grupo} className="cdf-cm-grupo">
                <h3 className="cdf-cm-grupo-t"><i className={`fas ${icono}`} aria-hidden="true" />{titulo}</h3>
                {data.secciones.filter((s) => s.grupo === grupo).map((seccion) => {
                  const resto = seccion.campos.filter((c) => !claves.has(c.clave));
                  if (!resto.length) return null;
                  return (
                    <SeccionPlegable key={seccion.titulo} id={`cdf-cm-sec-${grupo}-${seccion.titulo.replace(/\W+/g, "-").toLowerCase()}`}
                      titulo={seccion.titulo} campos={resto} abierta={aCorregir.length === 0} modificados={modificados} />
                  );
                })}
              </div>
            ))}
          </div>
          <div className="cdf-cm-barra">
            <button type="button" className="cdf-btn cdf-btn--danger" disabled={enviando} onClick={() => setPedido({
              titulo: `Quitar la fila ${data.numero_fila}`, url: data.urls.quitar, boton: "Quitar fila", peligro: true,
              texto: <p className="mb-0">¿Quitar la fila {data.numero_fila} del lote? No se cargará y se descartan los cambios sin guardar.</p>,
            })}><i className="fas fa-minus-circle" aria-hidden="true" />Quitar fila</button>
            <span className="cdf-cm-pendientes" role="status">
              {modificados.size > 0 ? <><i className="fas fa-circle" aria-hidden="true" />{plural(modificados.size, "cambio sin guardar", "cambios sin guardar")}</> : "Sin cambios"}
            </span>
            <a className="cdf-btn" href={data.urls.detalle}>Cancelar</a>
            <button type="submit" className={`cdf-btn${data.otras_con_error ? "" : " cdf-btn--primary"}`} disabled={enviando}>
              <i className={`fas ${enviando ? "fa-spinner fa-spin" : "fa-save"}`} aria-hidden="true" />{enviando ? "Guardando…" : "Guardar y revalidar"}
            </button>
            {data.otras_con_error > 0 && (
              <button type="submit" data-siguiente="1" className="cdf-btn cdf-btn--primary" disabled={enviando}
                title={`Quedan ${plural(data.otras_con_error, "otra fila", "otras filas")} con error`}>
                Guardar y seguir con la próxima<i className="fas fa-arrow-right" aria-hidden="true" />
              </button>
            )}
          </div>
        </form>
        {pedido && <ConfirmarPost pedido={pedido} cerrar={() => setPedido(null)} />}
      </div>
    </>
  );
}

function FilaPage({ id, fila }: { id: string; fila: string }) {
  const state = useCdfPage(`${API}${id}/filas/${fila}/`, filaPageValid);
  const redirect = state.status === "ready" && "redirect" in state.data ? state.data.redirect : null;
  useEffect(() => { if (redirect) navigation.assign(redirect); }, [redirect]);
  if (redirect) return <main role="status">Redirigiendo…</main>;
  // Without a redirect, a ready page is the row form.
  return renderCdf(state as CdfState<FilaData>, (data) => ({
    title: `Editar fila ${data.numero_fila}`,
    heading: `Editar fila ${data.numero_fila}`,
    breadcrumb: breadcrumb([{ text: "Carga masiva", url: HISTORIAL }, { text: "Lote", url: data.urls.detalle }, { text: `Fila ${data.numero_fila}` }]),
    backHref: data.urls.detalle,
    content: <FilaContent data={data} />,
  }));
}

// --- Edit log -----------------------------------------------------------------------------

export function EdicionesContent({ data }: { data: EdicionesData }) {
  return (
    <>
      {STYLESHEET}
      <div className="container-fluid cdf-page cdf-cm">
        <div className="cdf-hero">
          <div className="cdf-hero-block">
            <h1>{data.nombre_archivo}</h1>
            <p className="cdf-hero-sub"><span><i className="fas fa-pen" aria-hidden="true" />Cambios hechos en la vista previa del lote</span></p>
          </div>
          <div className="cdf-hero-side"><a className="cdf-btn" href={data.urls.detalle}><i className="fas fa-arrow-left" aria-hidden="true" />Volver al lote</a></div>
        </div>
        <section className="cdf-card" aria-labelledby="cdf-cm-ediciones">
          <div className="cdf-card-head" id="cdf-cm-ediciones">
            <i className="fas fa-pen" aria-hidden="true" />Cambios registrados
            {data.count > 0 && <span className="cdf-head-tools cdf-cm-head-count">{plural(data.count, "cambio", "cambios")}</span>}
          </div>
          {data.results.length === 0 ? (
            <div className="cdf-empty">
              <i className="fas fa-pen" aria-hidden="true" />
              <p className="cdf-empty-t">El lote no tiene ediciones</p>
              <p className="cdf-empty-s">Acá se registra cada celda corregida y cada fila quitada.</p>
            </div>
          ) : (
            <div className="cdf-card-body--flush cdf-tbl-scroll">
              <table className="cdf-table">
                <thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Fila</th><th>Columna</th><th>Valor anterior</th><th>Valor nuevo</th></tr></thead>
                <tbody>
                  {data.results.map((e, i) => (
                    <tr key={i}>
                      <td className="text-nowrap">{e.fecha}</td>
                      <td>{e.usuario}</td>
                      <td className="cdf-cm-num">{e.numero_fila}</td>
                      <td>{e.columna || <span className="cdf-td-muted">Fila completa</span>}</td>
                      <td className="cdf-cm-valor-anterior">{e.valor_anterior || <span className="cdf-td-muted">(vacío)</span>}</td>
                      <td>{e.valor_nuevo || <span className="cdf-td-muted">(vacío)</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Paginas data={data} />
        </section>
      </div>
    </>
  );
}

function EdicionesPage({ id }: { id: string }) {
  const state = useCdfPage(`${API}${id}/ediciones/${window.location.search}`, edicionesValid);
  return renderCdf(state, (data) => ({
    title: "Ediciones del lote",
    heading: "Ediciones del lote",
    breadcrumb: breadcrumb([{ text: "Carga masiva", url: HISTORIAL }, { text: "Lote", url: data.urls.detalle }, { text: "Ediciones" }]),
    backHref: data.urls.detalle,
    content: <EdicionesContent data={data} />,
  }));
}

// --- Route ------------------------------------------------------------------------------------

type Params = { screen: "list" } | { screen: "detail"; id: string } | { screen: "fila"; id: string; fila: string } | { screen: "ediciones"; id: string };

export const cdfCargaMasivaRoute: RouteDefinition<Params> = {
  name: "cdf-carga-masiva",
  match: (pathname) => {
    const m = /^\/centrodefamilia\/beneficiarios\/carga-masiva\/(?:([1-9]\d*)\/(?:(ediciones)\/|filas\/([1-9]\d*)\/editar\/)?)?$/.exec(pathname);
    if (!m) return null;
    if (!m[1]) return { screen: "list" };
    if (m[2]) return { screen: "ediciones", id: m[1] };
    if (m[3]) return { screen: "fila", id: m[1], fila: m[3] };
    return { screen: "detail", id: m[1] };
  },
  render: (params) => {
    if (params.screen === "list") return <ListPage />;
    if (params.screen === "ediciones") return <EdicionesPage id={params.id} />;
    if (params.screen === "fila") return <FilaPage id={params.id} fila={params.fila} />;
    return <DetailPage id={params.id} />;
  },
};
