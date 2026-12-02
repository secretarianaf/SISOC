/* eslint-disable react-refresh/only-export-components -- the unit surface is this route module; its screen, validator and navigation seam live here with the route. */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { safeInternalPath } from "../webAccess";
import { client, internal, messagesValid, record, renderCdi, text, useCdiPage, type CdiMessage } from "./cdiFrame";
import { NativeModal } from "./nativeParity";
import { Pagination } from "./listControls";
import type { RouteDefinition } from "./types";

/**
 * CDI09.01 centre detail / legajo (`centrodeinfancia/centrodeinfancia_detail.html`): hero, header
 * actions, the side-tab folder (general, funcionamiento, users), the nómina summary, workers,
 * recent forms, quality form and the observations table. Every value comes rendered by the
 * backend with the native template expressions. Writes keep the native views: the user status
 * modal, the worker soft delete and the observation modal each POST once and then reload the
 * page the way the native redirect does. The interventions card (flag off everywhere) stays
 * native: the backend answers 409 and the preview entry serves the native page.
 */
type Item = { icon: string; label: string; value: string };
type Password = { kind: "value" | "changed" | "unavailable"; value: string };
type Acciones = { activo: boolean; usuario: string; url: string };
type Usuario = {
  id: number; username: string; responsable: boolean; nombre: string; email: string; estado: "activo" | "suspendido" | "baja";
  motivo: string; password?: Password; acciones?: Acciones | null;
};
type Trabajador = { id: number; nombre: string; subcomponente: string; funcion: string; fecha_carga: string; ver: string; editar: string | null; eliminar: string | null };
type Formulario = { id: string; fecha: string; respondente: string; actualizado: string; ver: string; editar: string | null };
type Calidad = { id: string; fecha: string; enviado_por: string; ver: string };
type Observacion = { id: number; fecha: string; observador: string; texto: string; ver: string };
/** CDI status (#2945): pill tone and label, same palette as the users' status. */
const ESTADOS_CDI = { activo: ["cdf-pill--success", "Activo"], pendiente: ["cdf-pill--gold", "Pendiente"], baja: ["cdf-pill--muted", "Baja"] } as const;
type EstadoCdi = keyof typeof ESTADOS_CDI;
const estadoCdi = (v: unknown): v is EstadoCdi => typeof v === "string" && Object.hasOwn(ESTADOS_CDI, v);
/** One declared month of "Días de apertura" (#3013): `periodo` is "AAAA-MM". */
type MesDiasApertura = { periodo: string; periodo_display: string; valor: "si" | "no"; valor_display: string; actualizado_por: string; fecha_actualizacion: string };
/**
 * `ultimo` is null when no month was declared ("Sin dato"). `anios` and `meses` build the month/year
 * selects; `mes_minimo`/`mes_maximo` ("AAAA-MM") disable the months that cannot be declared.
 */
type DiasApertura = {
  ultimo: MesDiasApertura | null; historial: MesDiasApertura[]; anios: number[]; meses: { valor: string; nombre: string }[];
  mes_minimo: string | null; mes_maximo: string;
};
const DIAS_APERTURA_TITULO = "El CDI abrió el 90% o más de los días de apertura previstos";
export type CentroDetalleData = {
  centro: { id: number; nombre: string; codigo_cdi: string; lista_url: string; estado: EstadoCdi; estado_display: string; dias_apertura: DiasApertura };
  /** `trabajadores` is null when the Fuerza de Trabajo rule (#2943) hides the counter. */
  hero: { nomina: number; trabajadores: number | null; formularios: number | null; anio_inicio: string };
  header: { nomina_url: string; historial_url: string | null; generar_usuario_url: string | null; editar_url: string; eliminar_url: string; estado_url: string | null; dias_apertura_url: string | null };
  general: Item[];
  mapa: string | null;
  referente: { nombre: string; items: Item[] };
  funcionamiento: { items: Item[]; horarios: { dia: string; apertura: string; cierre: string }[] };
  usuarios: { credenciales: boolean; administrar: boolean; generar_url: string | null; columnas: number; filas: Usuario[] } | null;
  nomina: { asistencia_url: string | null; ver_url: string; hombres: number; mujeres: number; x: number; menores: number };
  /** Null when the Fuerza de Trabajo rule (#2943) hides the card. */
  trabajadores: { crear_url: string | null; filas: Trabajador[] } | null;
  formularios: { listado_url: string; crear_url: string | null; filas: Formulario[] } | null;
  calidad: { listado_url: string; cargar_url: string | null; borrador: boolean; borrador_fecha: string; total: number; filas: Calidad[] } | null;
  observaciones: {
    filas: Observacion[]; paginated: boolean; number: number; previous: number | null; next: number | null; range: (number | string)[];
    count: number | null; query_prefix: string; crear_url: string; campo: { label: string; rows: number; placeholder: string };
  };
  messages: CdiMessage[];
};

const integer = (v: unknown): v is number => Number.isSafeInteger(v);
const nullableText = (v: unknown) => v === null || text(v);
const nullablePath = (v: unknown) => v === null || internal(v);
const itemsValid = (v: unknown) => Array.isArray(v) && v.every((i) => record(i) && text(i.icon) && text(i.label) && text(i.value));
const rowsValid = (v: unknown, ok: (r: Record<string, unknown>) => boolean) => Array.isArray(v) && v.every((r) => record(r) && ok(r));

function usuariosValid(u: unknown) {
  if (u === null) return true;
  if (!record(u) || typeof u.credenciales !== "boolean" || typeof u.administrar !== "boolean" || !nullablePath(u.generar_url) || !integer(u.columnas)) return false;
  return rowsValid(u.filas, (f) => integer(f.id) && text(f.username) && typeof f.responsable === "boolean" && text(f.nombre) && text(f.email) &&
    ["activo", "suspendido", "baja"].includes(f.estado as string) && text(f.motivo) &&
    (f.password === undefined || (record(f.password) && ["value", "changed", "unavailable"].includes(f.password.kind as string) && text(f.password.value))) &&
    (f.acciones === undefined || f.acciones === null || (record(f.acciones) && typeof f.acciones.activo === "boolean" && text(f.acciones.usuario) && text(f.acciones.url))));
}

const PERIODO = /^\d{4}-\d{2}$/;
const periodo = (v: unknown) => text(v) && PERIODO.test(v as string);
const mesDiasAperturaValid = (m: unknown) => record(m) && periodo(m.periodo) && text(m.periodo_display) && (m.valor === "si" || m.valor === "no") &&
  text(m.valor_display) && text(m.actualizado_por) && text(m.fecha_actualizacion);
function diasAperturaValid(d: unknown) {
  return record(d) && (d.ultimo === null || mesDiasAperturaValid(d.ultimo)) && Array.isArray(d.historial) && d.historial.every(mesDiasAperturaValid) &&
    Array.isArray(d.anios) && d.anios.length > 0 && d.anios.every(integer) &&
    Array.isArray(d.meses) && d.meses.every((m) => record(m) && text(m.valor) && /^\d{2}$/.test(m.valor as string) && text(m.nombre)) &&
    (d.mes_minimo === null || periodo(d.mes_minimo)) && periodo(d.mes_maximo);
}

export function centroDetalleValid(v: unknown): v is CentroDetalleData {
  if (!record(v) || !record(v.centro) || !record(v.hero) || !record(v.header) || !record(v.referente) || !record(v.funcionamiento) ||
    !record(v.nomina) || !(v.trabajadores === null || record(v.trabajadores)) || !record(v.observaciones)) return false;
  const c = v.centro, h = v.header, o = v.observaciones, n = v.nomina;
  const t = v.trabajadores, f = v.formularios, q = v.calidad;
  return integer(c.id) && text(c.nombre) && text(c.codigo_cdi) && internal(c.lista_url) && estadoCdi(c.estado) && text(c.estado_display) && diasAperturaValid(c.dias_apertura) &&
    integer(v.hero.nomina) && (v.hero.trabajadores === null || integer(v.hero.trabajadores)) && (v.hero.formularios === null || integer(v.hero.formularios)) && text(v.hero.anio_inicio) &&
    internal(h.nomina_url) && nullablePath(h.historial_url) && nullablePath(h.generar_usuario_url) && internal(h.editar_url) && internal(h.eliminar_url) && nullablePath(h.estado_url) && nullablePath(h.dias_apertura_url) &&
    itemsValid(v.general) && nullableText(v.mapa) && text(v.referente.nombre) && itemsValid(v.referente.items) && itemsValid(v.funcionamiento.items) &&
    rowsValid(v.funcionamiento.horarios, (x) => text(x.dia) && text(x.apertura) && text(x.cierre)) && usuariosValid(v.usuarios) &&
    nullablePath(n.asistencia_url) && internal(n.ver_url) && ["hombres", "mujeres", "x", "menores"].every((k) => integer(n[k])) &&
    (t === null || (record(t) && nullablePath(t.crear_url) && rowsValid(t.filas, (r) => integer(r.id) && text(r.nombre) && text(r.subcomponente) && text(r.funcion) && text(r.fecha_carga) && internal(r.ver) && nullablePath(r.editar) && nullableText(r.eliminar)))) &&
    (f === null || (record(f) && internal(f.listado_url) && nullablePath(f.crear_url) && rowsValid(f.filas, (r) => text(r.id) && text(r.fecha) && text(r.respondente) && text(r.actualizado) && internal(r.ver) && nullablePath(r.editar)))) &&
    (q === null || (record(q) && internal(q.listado_url) && nullablePath(q.cargar_url) && typeof q.borrador === "boolean" && text(q.borrador_fecha) && integer(q.total) &&
      rowsValid(q.filas, (r) => text(r.id) && text(r.fecha) && text(r.enviado_por) && internal(r.ver)))) &&
    rowsValid(o.filas, (r) => integer(r.id) && text(r.fecha) && text(r.observador) && text(r.texto) && internal(r.ver)) &&
    typeof o.paginated === "boolean" && integer(o.number) && (o.previous === null || integer(o.previous)) && (o.next === null || integer(o.next)) &&
    Array.isArray(o.range) && o.range.every((x) => integer(x) || text(x)) && (o.count === null || integer(o.count)) && text(o.query_prefix) && text(o.crear_url) &&
    record(o.campo) && text(o.campo.label) && integer(o.campo.rows) && text(o.campo.placeholder) && messagesValid(v.messages);
}

/**
 * Full-page load of the page the native redirect points to. A redirect that only changes the hash
 * (`#usuarios`) would not reload, so the same path reloads with the hash kept; replaceable in tests.
 */
export const centroDetalleNavigation = {
  go(to: string) {
    const target = new URL(to, window.location.href);
    if (target.pathname + target.search === window.location.pathname + window.location.search) {
      if (target.hash) window.location.hash = target.hash;
      window.location.reload();
    } else window.location.assign(target.pathname + target.search + target.hash);
  },
};

const api = (url: string) => url.replace(/^\/api\//, "");
const href = (url: string) => safeInternalPath(url) ?? "/";

/** Hero pill of "Días de apertura" (#3013): the latest declared month, or "Sin dato". */
function DiasAperturaPill({ ultimo }: { ultimo: MesDiasApertura | null }) {
  const tono = !ultimo ? "cdf-pill--muted" : ultimo.valor === "si" ? "cdf-pill--success" : "cdf-pill--danger";
  return (
    <span className={`cdf-pill ${tono}`} id="cdiDiasAperturaPill" title={`¿${DIAS_APERTURA_TITULO}?`}>
      {ultimo ? `Días de apertura ${ultimo.periodo_display}: ${ultimo.valor_display}` : "Días de apertura: Sin dato"}
    </span>
  );
}

function InfoItem({ item }: { item: Item }) {
  return (
    <div className="cdf-info-item">
      <i className={`bi ${item.icon}`} />
      <div>
        <div className="cdf-info-label">{item.label}</div>
        <div className="cdf-info-value">{item.value}</div>
      </div>
    </div>
  );
}

/** `{% block app-header %}`: native links, the "Estado" and "Días de apertura" buttons and the "Acciones" Bootstrap dropdown. */
function HeaderActions({ header, centro }: { header: CentroDetalleData["header"]; centro: CentroDetalleData["centro"] }) {
  const [open, setOpen] = useState(false);
  const [estadoAbierto, setEstadoAbierto] = useState(false);
  const [diasAbierto, setDiasAbierto] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (!group.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("click", outside);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("click", outside); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="row g-2 align-items-center">
      <div className="col-12 col-lg d-flex flex-wrap justify-content-start justify-content-lg-end gap-2 align-items-center header-actions">
        <a href={href(header.nomina_url)} className="btn btn-md btn-outline-light"><i className="bi bi-people me-1" />Ver Nómina</a>
        {header.historial_url && <a href={href(header.historial_url)} className="btn btn-md btn-outline-light"><i className="bi bi-journal-text me-1" />Historial</a>}
        {header.estado_url && <button type="button" className="btn btn-md btn-outline-light" onClick={() => setEstadoAbierto(true)}><i className="bi bi-toggles me-1" />Estado</button>}
        {header.dias_apertura_url && <button type="button" className="btn btn-md btn-outline-light" onClick={() => setDiasAbierto(true)}><i className="bi bi-calendar-check me-1" />Días de apertura</button>}
        <div className="btn-group" ref={group}>
          <button className={`btn btn-md dropdown-toggle${open ? " show" : ""}`} type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
            <i className="bi bi-list" />Acciones{" "}
          </button>
          <ul className={`dropdown-menu dropdown-menu-end${open ? " show" : ""}`} data-bs-popper={open ? "static" : undefined}>
            {header.generar_usuario_url && (
              <li><a className="dropdown-item" href={href(header.generar_usuario_url)}><i className="bi bi-person-plus me-1" />Generar usuario</a></li>
            )}
            <li><a className="dropdown-item" href={href(header.editar_url)}><i className="bi bi-pencil me-1" />Editar</a></li>
            <li><a className="dropdown-item text-danger" href={href(header.eliminar_url)}><i className="bi bi-trash me-1" />Eliminar</a></li>
          </ul>
        </div>
      </div>
      {estadoAbierto && header.estado_url && (
        <EstadoCentroModal url={header.estado_url} nombre={centro.nombre} actual={centro.estado} close={() => setEstadoAbierto(false)} />
      )}
      {diasAbierto && header.dias_apertura_url && (
        <DiasAperturaModal url={header.dias_apertura_url} datos={centro.dias_apertura} close={() => setDiasAbierto(false)} />
      )}
    </div>
  );
}

const ACCIONES_USUARIO = {
  suspender: { texto: "¿Suspender a {usuario}? No va a poder ingresar al centro hasta que se lo reactive.", boton: "Suspender", clase: "btn-warning", motivo: true },
  reactivar: { texto: "¿Reactivar a {usuario}? Vuelve a tener acceso al centro.", boton: "Reactivar", clase: "btn-success", motivo: false },
  baja: { texto: "¿Dar de baja a {usuario}? Pierde el acceso a este centro de forma definitiva y libera un cupo.", boton: "Dar de baja", clase: "btn-danger", motivo: true },
} as const;
type Accion = keyof typeof ACCIONES_USUARIO;

/** One POST per confirmation to a native write; the native redirect is followed, a failure is announced, never retried. */
function useWrite() {
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  async function send(url: string, body: URLSearchParams, onRejected?: (data: unknown) => void) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const { data, status } = await client.post(api(url), body, { validateStatus: () => true });
      if (record(data) && data.ok === true && internal(data.redirect)) { centroDetalleNavigation.go(data.redirect as string); return; }
      if (onRejected) onRejected(status === 400 ? data : null);
      else window.alert(record(data) && text(data.detail) ? data.detail : "No se pudo completar la acción.");
    } catch {
      window.alert("Error de conexión. Intentá nuevamente.");
    }
    sending.current = false;
    setBusy(false);
  }
  return { busy, send };
}

function EstadoUsuarioModal({ acceso, accion, close }: { acceso: Acciones; accion: Accion; close: () => void }) {
  const cfg = ACCIONES_USUARIO[accion];
  const [motivo, setMotivo] = useState("");
  const { busy, send } = useWrite();
  function submit(e: FormEvent) {
    e.preventDefault();
    void send(acceso.url, new URLSearchParams({ accion, motivo }));
  }
  return (
    <NativeModal id="modalEstadoUsuario" title="Confirmar" close={close} busy={busy} size=" modal-dialog-centered" controls="button:not([disabled]),textarea:not([disabled])">
      <div className="modal-content">
        <form method="post" id="usuarioEstadoForm" onSubmit={submit}>
          <div className="modal-header">
            <h5 className="modal-title" id="modalEstadoUsuarioLabel">Confirmar</h5>
            <button type="button" className="btn-close btn-close-white" aria-label="Cerrar" onClick={close} />
          </div>
          <div className="modal-body">
            <p id="usuarioEstadoTexto">{cfg.texto.replace("{usuario}", acceso.usuario || "este usuario")}</p>
            <div id="usuarioEstadoMotivoGrupo" hidden={!cfg.motivo}>
              <label htmlFor="usuarioEstadoMotivo" className="form-label">Motivo *</label>
              <textarea className="form-control" id="usuarioEstadoMotivo" name="motivo" rows={3} maxLength={500} required={cfg.motivo}
                value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              <small className="text-muted">Queda registrado en la auditoría.</small>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={close}>Cancelar</button>
            <button type="submit" className={`btn ${cfg.clase}`} id="usuarioEstadoConfirmar" disabled={busy}>{cfg.boton}</button>
          </div>
        </form>
      </div>
    </NativeModal>
  );
}

/** "Estado" modal of the legajo (#2945): one POST to the native status view, then the native redirect. */
function EstadoCentroModal({ url, nombre, actual, close }: { url: string; nombre: string; actual: EstadoCdi; close: () => void }) {
  const [estado, setEstado] = useState<EstadoCdi>(actual);
  const { busy, send } = useWrite();
  function submit(e: FormEvent) {
    e.preventDefault();
    void send(url, new URLSearchParams({ estado }));
  }
  // Rendered from the app header, outside the page body: the wrapper gives it the CDI modal look.
  return (
    <div className="cdf-page cdi-page position-absolute">
      <NativeModal id="modalEstadoCentro" title="Estado del CDI" close={close} busy={busy} size=" modal-dialog-centered cdi-estado-modal" controls="button:not([disabled]),input:not([disabled])">
        <div className="modal-content">
          <form method="post" id="centroEstadoForm" onSubmit={submit}>
            <div className="modal-header">
              <h5 className="modal-title" id="modalEstadoCentroLabel">Estado del CDI</h5>
              <button type="button" className="btn-close btn-close-white" aria-label="Cerrar" onClick={close} />
            </div>
            <div className="modal-body">
              <fieldset>
                <legend className="cdi-estado-legend">Elegí el estado de <strong>«{nombre}»</strong></legend>
                <div className="cdi-estado-opciones">
                  {(Object.keys(ESTADOS_CDI) as EstadoCdi[]).map((valor) => (
                    <label className="cdi-estado-opcion" htmlFor={`centroEstado-${valor}`} key={valor}>
                      <input className="form-check-input" type="radio" name="estado" id={`centroEstado-${valor}`} value={valor} required
                        checked={estado === valor} onChange={() => setEstado(valor)} />
                      <span className="cdi-estado-opcion__nombre">{ESTADOS_CDI[valor][1]}</span>
                      <span className={`cdi-estado-dot cdi-estado-dot--${valor}`} aria-hidden="true" />
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="cdi-estado-nota mb-0">
                <i className="bi bi-info-circle" aria-hidden="true" />
                <span>Un CDI en Pendiente o Baja no figura en los PDF descargables, ni él ni sus trabajadores ni su nómina. El cambio queda registrado en el historial.</span>
              </p>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={close}>Cancelar</button>
              <button type="submit" className="btn btn-primary" id="centroEstadoConfirmar" disabled={busy}>Confirmar</button>
            </div>
          </form>
        </div>
      </NativeModal>
    </div>
  );
}

/**
 * "Días de apertura" modal of the legajo (#3013): month + Sí/No, one POST to the native view, then
 * the native redirect (which carries the success or validation message). Choosing a month that is
 * already declared preselects its answer; the declared months are listed below.
 */
function DiasAperturaModal({ url, datos, close }: { url: string; datos: DiasApertura; close: () => void }) {
  const [anio, setAnio] = useState(String(datos.anios[0]));
  const [mes, setMes] = useState("");
  const [valor, setValor] = useState<"si" | "no" | "">("");
  const { busy, send } = useWrite();
  const fueraDeRango = (a: string, m: string) => `${a}-${m}` > datos.mes_maximo || (datos.mes_minimo !== null && `${a}-${m}` < datos.mes_minimo);
  /** Picking a month (or a year) keeps only an in-range month and preselects its declared answer. */
  function elegir(nuevoAnio: string, nuevoMes: string) {
    const m = nuevoMes && !fueraDeRango(nuevoAnio, nuevoMes) ? nuevoMes : "";
    setAnio(nuevoAnio);
    setMes(m);
    setValor((m && datos.historial.find((h) => h.periodo === `${nuevoAnio}-${m}`)?.valor) || "");
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void send(url, new URLSearchParams({ periodo: `${anio}-${mes}`, abrio_90: valor }));
  }
  return (
    // Rendered from the app header, outside the page body: same wrapper as the Estado modal.
    <div className="cdf-page cdi-page position-absolute">
      <NativeModal id="modalDiasApertura" title="Días de apertura" close={close} busy={busy} size=" modal-dialog-centered cdi-estado-modal" controls="button:not([disabled]),input:not([disabled])">
        <div className="modal-content">
          <form method="post" id="diasAperturaForm" onSubmit={submit}>
            <div className="modal-header">
              <h5 className="modal-title" id="modalDiasAperturaLabel">Días de apertura</h5>
              <button type="button" className="btn-close btn-close-white" aria-label="Cerrar" onClick={close} />
            </div>
            <div className="modal-body">
              <div className="cdi-dias-campo">
                <span className="cdi-estado-legend d-block" id="diasAperturaMesLabel">Mes</span>
                <div className="cdi-dias-periodo" role="group" aria-labelledby="diasAperturaMesLabel">
                  <select className="cdf-input" name="mes" id="diasAperturaMes" aria-label="Mes" required value={mes} onChange={(e) => elegir(anio, e.target.value)}>
                    <option value="">Elegí el mes</option>
                    {datos.meses.map((m) => <option key={m.valor} value={m.valor} disabled={fueraDeRango(anio, m.valor)}>{m.nombre}</option>)}
                  </select>
                  <select className="cdf-input" name="anio" id="diasAperturaAnio" aria-label="Año" required value={anio} onChange={(e) => elegir(e.target.value, mes)}>
                    {datos.anios.map((a) => <option key={a} value={String(a)}>{a}</option>)}
                  </select>
                </div>
              </div>
              <fieldset>
                <legend className="cdi-estado-legend">{DIAS_APERTURA_TITULO}</legend>
                <div className="cdi-estado-opciones cdi-dias-opciones">
                  {(["si", "no"] as const).map((opcion) => (
                    <label className="cdi-estado-opcion" htmlFor={`diasApertura-${opcion}`} key={opcion}>
                      <input className="form-check-input" type="radio" name="abrio_90" id={`diasApertura-${opcion}`} value={opcion} required
                        checked={valor === opcion} onChange={() => setValor(opcion)} />
                      <span className="cdi-estado-opcion__nombre">{opcion === "si" ? "Sí" : "No"}</span>
                      <span className={`cdi-estado-dot cdi-estado-dot--${opcion}`} aria-hidden="true" />
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="cdi-estado-nota mb-0" id="diasAperturaAviso">
                <i className="bi bi-info-circle" aria-hidden="true" />
                <span>Si el mes ya tiene una respuesta, se reemplaza. El cambio queda registrado en el historial.</span>
              </p>
              {datos.historial.length > 0 && (
                <div className="table-responsive cdi-dias-historial">
                  <table className="table table-sm" id="diasAperturaHistorial">
                    <caption className="caption-top">Meses declarados</caption>
                    <thead><tr><th scope="col">Mes</th><th scope="col">Respuesta</th><th scope="col">Última actualización</th></tr></thead>
                    <tbody>
                      {datos.historial.map((m) => (
                        <tr key={m.periodo}><td>{m.periodo_display}</td><td>{m.valor_display}</td><td>{m.fecha_actualizacion} por {m.actualizado_por}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={close}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>Confirmar</button>
            </div>
          </form>
        </div>
      </NativeModal>
    </div>
  );
}

function EliminarTrabajadorModal({ trabajador, close }: { trabajador: Trabajador; close: () => void }) {
  const { busy, send } = useWrite();
  function submit(e: FormEvent) {
    e.preventDefault();
    void send(trabajador.eliminar as string, new URLSearchParams());
  }
  return (
    <NativeModal id="modalEliminarTrabajador" title="Confirmar eliminación" close={close} busy={busy} size=" modal-dialog-centered">
      <div className="modal-content">
        <form method="post" id="trabajadorDeleteForm" onSubmit={submit}>
          <div className="modal-header">
            <h5 className="modal-title" id="modalEliminarTrabajadorLabel">Confirmar eliminación</h5>
            <button type="button" className="btn-close btn-close-white" aria-label="Cerrar" onClick={close} />
          </div>
          <div className="modal-body">
            <p className="mb-0">¿Está seguro de eliminar a <strong id="trabajadorDeleteName">{trabajador.nombre || "este trabajador"}</strong>?</p>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={close}>Cancelar</button>
            <button type="submit" className="btn btn-danger" disabled={busy}>Eliminar</button>
          </div>
        </form>
      </div>
    </NativeModal>
  );
}

function ObservacionModal({ data, centroUrl, close }: { data: CentroDetalleData["observaciones"]; centroUrl: string; close: () => void }) {
  const [valor, setValor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { busy, send } = useWrite();
  function submit(e: FormEvent) {
    e.preventDefault();
    void send(data.crear_url, new URLSearchParams({ observacion: valor, next: centroUrl }), (body) => {
      const errors = record(body) && record(body.errors) ? body.errors.observacion : null;
      const first = Array.isArray(errors) && record(errors[0]) && text(errors[0].message) ? errors[0].message : null;
      setError(first ?? "No se pudo guardar la observación.");
    });
  }
  return (
    <NativeModal id="modalObservacion" title="Nueva observación" close={close} busy={busy} size=" modal-dialog-centered" controls="button:not([disabled]),textarea:not([disabled])">
      <div className="modal-content">
        <form method="post" id="observacionModalForm" onSubmit={submit}>
          <div className="modal-header">
            <h5 className="modal-title" id="modalObservacionLabel">Nueva observación</h5>
            <button type="button" className="btn-close btn-close-white" aria-label="Close" onClick={close} />
          </div>
          <div className="modal-body">
            <div className="mb-3">
              <label htmlFor="id_observacion" className="form-label">{data.campo.label}</label>
              <textarea name="observacion" cols={40} rows={data.campo.rows} className="form-control" placeholder={data.campo.placeholder}
                required id="id_observacion" value={valor} onChange={(e) => setValor(e.target.value)} aria-invalid={error ? "true" : undefined} />
              {error && <div className="text-danger small" role="alert">{error}</div>}
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={close}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>Guardar observación</button>
          </div>
        </form>
      </div>
    </NativeModal>
  );
}

const PILLS = { activo: ["cdf-pill--success", "Activo"], suspendido: ["cdf-pill--gold", "Suspendido"], baja: ["cdf-pill--muted", "Baja"] } as const;

function UsuariosPanel({ data, open }: { data: NonNullable<CentroDetalleData["usuarios"]>; open: (acceso: Acciones, accion: Accion) => void }) {
  return (
    <>
      <div className="cdi-section-head">
        <h2 className="cdi-section-title">Usuarios del centro</h2>
        {data.generar_url && <a href={href(data.generar_url)} className="cdf-btn cdf-btn--primary"><i className="bi bi-person-plus" />Generar usuario</a>}
      </div>
      {data.credenciales && <small className="text-muted">Credenciales visibles solo para el referente del centro y administradores. La contraseña temporal se oculta automáticamente cuando el usuario la cambia.</small>}
      <hr className="cdi-divider" />
      <div className="cdf-tbl-scroll">
        <table className="cdf-table">
          <thead>
            <tr>
              <th>Usuario</th><th>Nombre</th><th>Email</th><th>Estado</th>
              {data.credenciales && <th>Contraseña temporal</th>}
              {data.administrar && <th>Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {data.filas.length ? data.filas.map((u) => {
              const [tone, label] = PILLS[u.estado];
              return (
                <tr key={u.id}>
                  <td>
                    <code>{u.username}</code>
                    {u.responsable && <>{" "}<span className="cdf-pill cdf-pill--teal ms-1" title="Referente vigente en la ficha del CDI">Responsable</span></>}
                  </td>
                  <td>{u.nombre}</td>
                  <td>{u.email}</td>
                  <td><span className={`cdf-pill ${tone}`} title={u.estado !== "activo" && u.motivo ? `Motivo: ${u.motivo}` : undefined}>{label}</span></td>
                  {data.credenciales && (
                    <td>
                      {u.password?.kind === "value" ? <code>{u.password.value}</code>
                        : u.password?.kind === "changed" ? <span className="cdf-td-muted">Ya cambiada</span>
                        : <span className="cdf-td-muted">No disponible</span>}
                    </td>
                  )}
                  {data.administrar && (
                    <td>
                      {!u.acciones ? <span className="cdf-td-muted">—</span> : (
                        <div className="d-flex flex-wrap gap-1">
                          {u.acciones.activo
                            ? <button type="button" className="cdf-btn cdf-btn--gold usuario-estado-btn" onClick={() => open(u.acciones as Acciones, "suspender")}>Suspender</button>
                            : <button type="button" className="cdf-btn cdf-btn--success usuario-estado-btn" onClick={() => open(u.acciones as Acciones, "reactivar")}>Reactivar</button>}
                          {" "}<button type="button" className="cdf-btn cdf-btn--danger usuario-estado-btn" onClick={() => open(u.acciones as Acciones, "baja")}>Dar de baja</button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            }) : (
              <tr><td colSpan={data.columnas} className="text-center cdf-td-muted py-3">Sin usuarios generados para este centro.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

type Panel = { key: string; label: string; body: ReactNode };

/** "Carpeta con solapas laterales": sections up to the active one on the left rail, the rest on the right. */
function Folder({ panels }: { panels: Panel[] }) {
  const [active, setActive] = useState(() => Math.max(0, panels.findIndex((p) => `#${p.key}` === window.location.hash)));
  const rail = (side: "left" | "right") => panels.map((p, i) => ({ p, i })).filter(({ i }) => (side === "left" ? i <= active : i > active)).map(({ p, i }) => (
    <button key={p.key} type="button" className="cdi-side-tab" role="tab" aria-selected={i === active} onClick={() => setActive(i)}>
      <span>{p.label}</span>
    </button>
  ));
  return (
    <div className="cdi-shell">
      <div className="cdi-side-tabs cdi-side-tabs--left" id="cdiTabsLeft" role="tablist" aria-label="Secciones del centro">{rail("left")}</div>
      <div className="cdi-shell-content">
        {panels.map((p, i) => (
          <section key={p.key} className={`cdi-panel${i === active ? " is-active" : ""}`} data-panel={p.key} data-label={p.label} role="tabpanel">{p.body}</section>
        ))}
      </div>
      <div className="cdi-side-tabs cdi-side-tabs--right" id="cdiTabsRight" role="tablist" aria-label="Secciones pendientes">{rail("right")}</div>
    </div>
  );
}

/** Workers card of the legajo; rendered only when the Fuerza de Trabajo rule (#2943) allows it. */
function TrabajadoresCard({ data, term, setTerm, needle, eliminar }: {
  data: NonNullable<CentroDetalleData["trabajadores"]>; term: string; setTerm: (v: string) => void; needle: string; eliminar: (t: Trabajador) => void;
}) {
  return (
    <div className="cdf-card">
      <div className="cdf-card-head">
        <i className="bi bi-person-badge" /><span>Trabajadores</span>
        <div className="cdf-head-tools">
          <input id="trabajadorSearch" type="search" className="cdf-search" placeholder="Buscar trabajador…" value={term} onChange={(e) => setTerm(e.target.value)} />
          {data.crear_url && <>{" "}<a href={href(data.crear_url)} className="cdf-btn cdf-btn--gold">Agregar trabajador</a></>}
        </div>
      </div>
      <div className="cdf-tbl-scroll">
        <table className="cdf-table" id="tablaTrabajadores">
          <thead><tr><th>Apellido y nombre</th><th>Subcomponente</th><th>Función</th><th>Fecha de carga</th><th>Acciones</th></tr></thead>
          <tbody>
            {data.filas.length ? data.filas.map((t) => {
              const row = `${t.nombre}${t.subcomponente}${t.funcion}${t.fecha_carga}Ver${t.editar ? "Editar" : ""}${t.eliminar ? "Eliminar" : ""}`;
              return (
                <tr key={t.id} hidden={needle !== "" && !row.toLowerCase().includes(needle)}>
                  <td>{t.nombre}</td><td>{t.subcomponente}</td><td>{t.funcion}</td><td>{t.fecha_carga}</td>
                  <td>
                    <div className="cdf-actions">
                      <a href={href(t.ver)} className="cdf-btn cdf-btn--primary">Ver</a>
                      {t.editar && <>{" "}<a href={href(t.editar)} className="cdf-btn cdf-btn--gold">Editar</a></>}
                      {t.eliminar && <>{" "}<button type="button" className="cdf-btn cdf-btn--danger trabajador-eliminar-btn" onClick={() => eliminar(t)}>Eliminar</button></>}
                    </div>
                  </td>
                </tr>
              );
            }) : <tr><td colSpan={5} className="text-center cdf-td-muted py-3">No hay trabajadores asociados a este centro.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const STATS = [["blue", "hombres", "Hombres"], ["pink", "mujeres", "Mujeres"], ["purple", "x", "Género X"], ["gold", "menores", "Menores de edad"]] as const;

type Dialog = { kind: "estado"; acceso: Acciones; accion: Accion } | { kind: "trabajador"; trabajador: Trabajador } | { kind: "observacion" } | null;

export function CentroDetalleContent({ data }: { data: CentroDetalleData }) {
  const { centro, hero, usuarios, nomina, formularios, calidad, observaciones: obs } = data;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [term, setTerm] = useState("");
  const centroUrl = `/centrodeinfancia/detalle/${centro.id}`;
  const needle = term.trim().toLowerCase();
  const panels: Panel[] = [
    {
      key: "general", label: "Información general",
      body: (
        <>
          <div className="cdi-section-head"><h2 className="cdi-section-title">Información general del centro</h2></div>
          <hr className="cdi-divider" />
          <div className="row gx-4 gy-3">
            <div className="col-lg-7"><div className="cdf-info-grid">{data.general.map((i) => <InfoItem key={i.label} item={i} />)}</div></div>
            <div className="col-lg-5">
              <div className="cdf-map">
                {data.mapa ? <iframe src={data.mapa} title="Mapa de ubicación del centro" allowFullScreen /> : <span>No hay datos suficientes para cargar el mapa.</span>}
              </div>
            </div>
          </div>
          <hr className="cdi-divider" />
          <div className="cdi-section-head"><h2 className="cdi-section-title">Referente del centro</h2></div>
          <div className="cdf-info-grid">
            <InfoItem item={{ icon: "bi-person", label: "Nombre y apellido", value: data.referente.nombre }} />
            {data.referente.items.map((i) => <InfoItem key={i.label} item={i} />)}
          </div>
        </>
      ),
    },
    {
      key: "funcionamiento", label: "Funcionamiento",
      body: (
        <>
          <div className="cdi-section-head"><h2 className="cdi-section-title">Funcionamiento</h2></div>
          <hr className="cdi-divider" />
          <div className="cdf-info-grid">
            {data.funcionamiento.items.map((i) => <InfoItem key={i.label} item={i} />)}
            <div className="cdf-info-item">
              <i className="bi bi-clock" />
              <div>
                <div className="cdf-info-label">Horarios por día</div>
                <div className="cdf-info-value">
                  {data.funcionamiento.horarios.length
                    ? <ul className="mb-0 ps-3">{data.funcionamiento.horarios.map((h) => <li key={h.dia}>{h.dia}: {h.apertura} a {h.cierre}</li>)}</ul>
                    : <span>-</span>}
                </div>
              </div>
            </div>
          </div>
        </>
      ),
    },
  ];
  if (usuarios) panels.push({ key: "usuarios", label: "Usuarios del centro", body: <UsuariosPanel data={usuarios} open={(acceso, accion) => setDialog({ kind: "estado", acceso, accion })} /> });
  const close = () => setDialog(null);
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link href="https://fonts.googleapis.com/css2?family=Lora:wght@600;700&display=swap" rel="stylesheet" />
      <link rel="stylesheet" href="/static/custom/css/cdf.css" />
      <link rel="stylesheet" href="/static/custom/css/centrodeinfancia.css" />
      <div className="cdf-page cdi-page">
        <div className="cdf-hero">
          <div className="cdf-hero-block">
            <p className="cdi-hero-kicker">Centro de Desarrollo Infantil</p>
            <h1>{centro.nombre}</h1>
          </div>
          <div className="cdf-hero-side">
            {centro.codigo_cdi && <><span className="cdf-pill cdf-pill--gold">N° {centro.codigo_cdi}</span>{" "}</>}
            <span className={`cdf-pill ${ESTADOS_CDI[centro.estado][0]}`} id="cdiEstadoPill">{centro.estado_display}</span>{" "}
            <DiasAperturaPill ultimo={centro.dias_apertura.ultimo} />
          </div>
          <div className="cdi-hero-stats">
            <div className="cdi-hero-stat"><b>{hero.nomina}</b><span>Nómina</span></div>
            {hero.trabajadores !== null && <><div className="cdi-hero-stat-sep" /><div className="cdi-hero-stat"><b>{hero.trabajadores}</b><span>Trabajadores</span></div></>}
            {hero.formularios !== null && <><div className="cdi-hero-stat-sep" /><div className="cdi-hero-stat"><b>{hero.formularios}</b><span>Formularios</span></div></>}
            <div className="cdi-hero-stat-sep" />
            <div className="cdi-hero-stat"><b>{hero.anio_inicio}</b><span>Año de inicio</span></div>
          </div>
        </div>
        <Folder panels={panels} />
        <div className="cdi-section-head">
          <h2 className="cdi-section-title">Nómina</h2>
          {nomina.asistencia_url && <><a href={href(nomina.asistencia_url)} className="cdf-btn cdf-btn--gold"><i className="bi bi-calendar-check" />Tomar asistencia</a>{" "}</>}
          <a href={href(nomina.ver_url)} className="cdf-btn cdf-btn--primary"><i className="bi bi-people" />Ver nómina completa</a>
        </div>
        <div className="cdi-stats-row">
          {STATS.map(([dot, key, label]) => (
            <div key={key} className="cdi-stat-card">
              <span className={`cdi-stat-dot cdi-stat-dot--${dot}`} />
              <div><div className="cdi-stat-num">{nomina[key]}</div><div className="cdi-stat-lbl">{label}</div></div>
            </div>
          ))}
        </div>
        {data.trabajadores && <TrabajadoresCard data={data.trabajadores} term={term} setTerm={setTerm} needle={needle} eliminar={(t) => setDialog({ kind: "trabajador", trabajador: t })} />}
        {formularios && (
          <div className="cdf-card">
            <div className="cdf-card-head">
              <i className="bi bi-file-earmark-text" /><span>Formularios</span>
              <div className="cdf-head-tools">
                <a href={href(formularios.listado_url)} className="cdf-btn">Ver todos</a>
                {formularios.crear_url && <>{" "}<a href={href(formularios.crear_url)} className="cdf-btn cdf-btn--primary">Nuevo formulario</a></>}
              </div>
            </div>
            <div className="cdf-card-body pb-2"><small className="text-muted">Últimas 3 instancias del formulario del centro.</small></div>
            <div className="cdf-tbl-scroll">
              <table className="cdf-table">
                <thead><tr><th>ID</th><th>Fecha relevamiento</th><th>Quien responde</th><th>Actualizado</th><th>Acciones</th></tr></thead>
                <tbody>
                  {formularios.filas.length ? formularios.filas.map((f) => (
                    <tr key={f.id}>
                      <td>{f.id}</td><td>{f.fecha}</td><td>{f.respondente}</td><td>{f.actualizado}</td>
                      <td><div className="cdf-actions"><a href={href(f.ver)} className="cdf-btn cdf-btn--primary">Ver</a>{f.editar && <>{" "}<a href={href(f.editar)} className="cdf-btn cdf-btn--gold">Editar</a></>}</div></td>
                    </tr>
                  )) : <tr><td colSpan={5} className="text-center cdf-td-muted py-3">Todavía no hay formularios cargados para este centro.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {calidad && (
          <div className="cdf-card">
            <div className="cdf-card-head">
              <i className="bi bi-clipboard-check" /><span>Formulario de Calidad</span>
              <div className="cdf-head-tools">
                <a href={href(calidad.listado_url)} className="cdf-btn">Ver historial</a>
                {calidad.cargar_url && <>{" "}<a href={href(calidad.cargar_url)} className="cdf-btn cdf-btn--primary">{calidad.borrador ? "Continuar borrador" : "Nuevo formulario"}</a></>}
              </div>
            </div>
            <div className="cdf-card-body pb-2">
              <small className="text-muted">
                Últimos envíos ({calidad.total} en total).{calidad.borrador && <> Hay un borrador sin enviar, guardado el {calidad.borrador_fecha}.</>}
              </small>
            </div>
            <div className="cdf-tbl-scroll">
              <table className="cdf-table">
                <thead><tr><th>ID</th><th>Fecha de envío</th><th>Enviado por</th><th>Acciones</th></tr></thead>
                <tbody>
                  {calidad.filas.length ? calidad.filas.map((f) => (
                    <tr key={f.id}>
                      <td>{f.id}</td><td>{f.fecha}</td><td>{f.enviado_por}</td>
                      <td><div className="cdf-actions"><a href={href(f.ver)} className="cdf-btn cdf-btn--primary">Ver</a></div></td>
                    </tr>
                  )) : <tr><td colSpan={4} className="text-center cdf-td-muted py-3">Todavía no hay formularios de calidad enviados para este centro.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="cdf-card">
          <div className="cdf-card-head"><i className="bi bi-chat-left-text" /><span>Observaciones</span></div>
          <div className="cdf-card-body">
            <div className="d-flex mb-2">
              <button type="button" className="cdf-btn cdf-btn--primary ms-auto" onClick={() => setDialog({ kind: "observacion" })}>Agregar observación</button>
            </div>
            <div className="row mt-5 max-width-100">
              <div className="col-12">
                <div className="card">
                  <div className="card-body">
                    <div className="table-responsive-lg">
                      <table className="table table-bordered table-striped projects table-sm table-compact">
                        <thead><tr><th>Fecha</th><th>Observador</th><th>Observación</th><th>Acciones</th></tr></thead>
                        <tbody>
                          {obs.filas.length ? obs.filas.map((o) => (
                            <tr key={o.id}>
                              <td>{o.fecha}</td><td>{o.observador}</td><td>{o.texto}</td>
                              <td><a href={href(o.ver)} className="btn btn-sm btn-primary">Ver</a></td>
                            </tr>
                          )) : <tr><td colSpan={4} className="text-center text-muted py-4">Sin observaciones registradas.</td></tr>}
                        </tbody>
                      </table>
                    </div>
                    <Pagination paginated={obs.paginated} number={obs.number} previous={obs.previous} next={obs.next} range={obs.range}
                      href={(page) => `?${obs.query_prefix}observaciones_page=${page}`} count={obs.count} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        {dialog?.kind === "estado" && <EstadoUsuarioModal key={dialog.acceso.url + dialog.accion} acceso={dialog.acceso} accion={dialog.accion} close={close} />}
        {dialog?.kind === "trabajador" && <EliminarTrabajadorModal key={dialog.trabajador.id} trabajador={dialog.trabajador} close={close} />}
        {dialog?.kind === "observacion" && <ObservacionModal data={obs} centroUrl={centroUrl} close={close} />}
      </div>
    </>
  );
}

function CentroDetallePage({ centro }: { centro: string }) {
  const [state] = useCdiPage(`web/cdi/centros/${centro}/${window.location.search}`, centroDetalleValid);
  return renderCdi(state, (data) => ({
    title: `Centro de Desarrollo Infantil: ${data.centro.nombre}`,
    heading: "",
    appHeader: <HeaderActions header={data.header} centro={data.centro} />,
    bodyToasts: true,
    content: <CentroDetalleContent data={data} />,
  }));
}

const OWN = /^\/centrodeinfancia\/detalle\/([1-9]\d*)$/;

// Native URL of the CDI centre detail (CDI09.01); no trailing slash, like the Django route.
export const cdiCentroDetalleRoute: RouteDefinition<{ centro: string }> = {
  name: "cdi-centro-detalle",
  match: (pathname) => {
    const own = OWN.exec(pathname);
    return own ? { centro: own[1] } : null;
  },
  render: ({ centro }) => <CentroDetallePage centro={centro} />,
};
