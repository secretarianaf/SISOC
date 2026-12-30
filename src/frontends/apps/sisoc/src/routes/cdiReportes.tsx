/* eslint-disable react-refresh/only-export-components -- the unit surface is this route module; its screen lives here with the route. */
import { Fragment } from "react";
import { Breadcrumb, crumbsValid, internal, messagesValid, record, renderCdi, text, useCdiPage, type CdiMessage, type Crumb } from "./cdiFrame";
import type { RouteDefinition } from "./types";

/**
 * CDI08.02 reports screen (`centrodeinfancia/reportes.html`): province and
 * variant selectors, the native XLSX download and the Resumen preview. The
 * summary rows come computed from the backend; this page never recalculates them.
 */
export type ReportesData = {
  breadcrumb: Crumb[];
  provincias: { id: number; nombre: string }[];
  provincia_seleccionada: string;
  variantes: { value: string; label: string }[];
  resumen: { columnas: string[]; filas: string[][] };
  encuesta: EncuestaFiltros;
  /** Solo para Administrador SIMEPI; null para el resto. */
  encuesta_qr: { url_corta: string; url_qr: string } | null;
  urls: { pantalla: string; descarga: string; encuesta_descarga: string; encuesta_qr: string };
  messages: CdiMessage[];
};

type Opcion = { id: number; nombre: string };
/** Filtros de la descarga de la Encuesta de satisfacción de CDI. */
export type EncuestaFiltros = { departamentos: Opcion[]; centros: Opcion[]; salas: Opcion[]; canales: Opcion[] };

const opcionesValid = (v: unknown): v is Opcion[] =>
  Array.isArray(v) && v.every((o) => record(o) && Number.isSafeInteger(o.id) && text(o.nombre));

function encuestaValid(v: unknown): v is EncuestaFiltros {
  return record(v) && opcionesValid(v.departamentos) && opcionesValid(v.centros) && opcionesValid(v.salas) && opcionesValid(v.canales);
}

function reportesValid(v: unknown): v is ReportesData {
  if (!record(v) || !record(v.resumen) || !record(v.urls)) return false;
  const r = v.resumen, u = v.urls;
  return crumbsValid(v.breadcrumb) && text(v.provincia_seleccionada) && messagesValid(v.messages) &&
    Array.isArray(v.provincias) && v.provincias.every((p) => record(p) && Number.isSafeInteger(p.id) && text(p.nombre)) &&
    Array.isArray(v.variantes) && v.variantes.every((x) => record(x) && text(x.value) && text(x.label)) &&
    Array.isArray(r.columnas) && r.columnas.every(text) &&
    Array.isArray(r.filas) && r.filas.every((f) => Array.isArray(f) && f.length === 3 && f.every(text)) &&
    internal(u.pantalla) && internal(u.descarga) && internal(u.encuesta_descarga) && internal(u.encuesta_qr) &&
    encuestaValid(v.encuesta) &&
    (v.encuesta_qr === null || (record(v.encuesta_qr) && text(v.encuesta_qr.url_corta) && text(v.encuesta_qr.url_qr)));
}

export function ReportesContent({ data }: { data: ReportesData }) {
  const selected = data.provincias.some((p) => String(p.id) === data.provincia_seleccionada) ? data.provincia_seleccionada : "";
  return (
    <div className="container-fluid">
      <div className="card">
        <div className="card-body">
          <h3 className="mb-1">Reportes</h3>
          <p className="text-muted">
            El archivo Excel trae seis hojas: Resumen, Centros de Desarrollo
            Infantil, Trabajadores, Nómina, Diccionario y Metadatos. La hoja de
            Nómina incluye la validación RENAPER de cada niño o niña y de sus
            responsables legales.
          </p>
          <form method="get" action={data.urls.pantalla} className="row g-2 align-items-end">
            {data.provincias.length > 0 && <>
              <div className="col-12 col-md-4">
                <label htmlFor="provincia" className="form-label">Provincia</label>
                <select className="form-select" id="provincia" name="provincia" defaultValue={selected}>
                  <option value="">Todas</option>
                  {data.provincias.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </div>
              <div className="col-12 col-md-auto">
                <button type="submit" className="btn btn-secondary">
                  <i className="nav-icon bi bi-arrow-clockwise" />{" "}
                  Actualizar resumen
                </button>
              </div>
            </>}
            {data.variantes.length > 1 ? (
              <div className="col-12 col-md-4">
                <label htmlFor="variante" className="form-label">Tipo de reporte</label>
                <select className="form-select" id="variante" name="variante">
                  {data.variantes.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
                </select>
              </div>
            ) : data.variantes.map((v) => (
              <Fragment key={v.value}>
                <input type="hidden" name="variante" value={v.value} />
                <p className="col-12 text-muted mb-0">Reporte disponible: {v.label}.</p>
              </Fragment>
            ))}
            <div className="col-12 col-md-auto">
              <button type="submit" className="btn btn-primary" formAction={data.urls.descarga}>
                <i className="nav-icon bi bi-file-earmark-excel" />{" "}
                Descargar reporte (XLSX)
              </button>
            </div>
          </form>
        </div>
      </div>

      <EncuestaDescarga data={data} provincia={selected} />
      {data.encuesta_qr && <EncuestaQR qr={data.encuesta_qr} descarga={data.urls.encuesta_qr} />}

      <div className="card mt-3">
        <div className="card-body">
          <h3 className="mb-1">Vista previa: hoja Resumen</h3>
          <p className="text-muted">Es la primera hoja del archivo, tal como se descarga.</p>
          <div className="table-responsive">
            <table className="table table-bordered table-striped">
              <thead>
                <tr>{data.resumen.columnas.map((c) => <th key={c}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {data.resumen.filas.length ? data.resumen.filas.map((fila, index) => (
                  <tr key={index}>{fila.map((celda, i) => <td key={i}>{celda}</td>)}</tr>
                )) : (
                  <tr><td colSpan={3} className="text-muted">No hay centros en tu alcance.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function Seleccion({ id, name, label, todas, opciones, defaultValue }: { id: string; name: string; label: string; todas: string; opciones: Opcion[]; defaultValue?: string }) {
  return <>
    <label htmlFor={id} className="form-label">{label}</label>
    <select className="form-select" id={id} name={name} defaultValue={defaultValue ?? ""}>
      <option value="">{todas}</option>
      {opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
    </select>
  </>;
}

/** Descarga de la Encuesta de satisfacción de CDI, igual que reportes.html. */
function EncuestaDescarga({ data, provincia }: { data: ReportesData; provincia: string }) {
  const e = data.encuesta;
  return (
    <div className="card mt-3">
      <div className="card-body">
        <h3 className="mb-1">Encuesta de satisfacción de familias</h3>
        <p className="text-muted">
          Una fila por encuesta respondida, con el código y la etiqueta de cada
          respuesta. Para filtrar por departamento o centro, elegí la provincia del reporte
          arriba y tocá &quot;Actualizar resumen&quot;.
        </p>
        <form method="get" action={data.urls.encuesta_descarga} className="row g-2 align-items-end">
          <div className="col-6 col-md-3">
            <label htmlFor="encuesta-desde" className="form-label">Desde</label>
            <input type="date" className="form-control" id="encuesta-desde" name="desde" />
          </div>
          <div className="col-6 col-md-3">
            <label htmlFor="encuesta-hasta" className="form-label">Hasta</label>
            <input type="date" className="form-control" id="encuesta-hasta" name="hasta" />
          </div>
          {data.provincias.length > 0 && <div className="col-12 col-md-6">
            <Seleccion id="encuesta-provincia" name="provincia" label="Jurisdicción" todas="Todas" opciones={data.provincias} defaultValue={provincia} />
          </div>}
          {e.departamentos.length > 0 && <div className="col-12 col-md-6">
            <Seleccion id="encuesta-departamento" name="departamento" label="Departamento" todas="Todos" opciones={e.departamentos} />
          </div>}
          {e.centros.length > 0 && <div className="col-12 col-md-6">
            <Seleccion id="encuesta-centro" name="centro" label="Centro" todas="Todos" opciones={e.centros} />
          </div>}
          <div className="col-6 col-md-3">
            <Seleccion id="encuesta-sala" name="sala" label="Sala" todas="Todas" opciones={e.salas} />
          </div>
          <div className="col-6 col-md-3">
            <Seleccion id="encuesta-canal" name="canal" label="Canal" todas="Todos" opciones={e.canales} />
          </div>
          <div className="col-12 col-md-auto">
            <button type="submit" className="btn btn-primary" name="formato" value="xlsx">
              <i className="nav-icon bi bi-file-earmark-excel" />{" "}
              Descargar encuesta (XLSX)
            </button>
          </div>
          <div className="col-12 col-md-auto">
            <button type="submit" className="btn btn-outline-primary" name="formato" value="csv">
              <i className="nav-icon bi bi-filetype-csv" />{" "}
              Descargar encuesta (CSV)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** QR y enlace acortado de la encuesta (RF-03), igual que reportes.html. */
function EncuestaQR({ qr, descarga }: { qr: { url_corta: string; url_qr: string }; descarga: string }) {
  return (
    <div className="card mt-3">
      <div className="card-body">
        <h3 className="mb-1">QR y enlace de la encuesta</h3>
        <p className="text-muted">
          Un único QR y un único enlace para todo el país: la familia elige el
          centro dentro de la encuesta. El QR registra el canal &quot;QR&quot; y el enlace,
          el canal &quot;URL acortada&quot;.
        </p>
        <div className="row g-2 align-items-end">
          <div className="col-12 col-md-6">
            <label htmlFor="encuesta-url-corta" className="form-label">Enlace para difundir</label>
            <input type="text" className="form-control" id="encuesta-url-corta" value={qr.url_corta} readOnly />
          </div>
          <div className="col-12 col-md-auto">
            <a className="btn btn-primary" href={`${descarga}?formato=png`}>
              <i className="nav-icon bi bi-qr-code" />{" "}
              Descargar QR (PNG)
            </a>
          </div>
          <div className="col-12 col-md-auto">
            <a className="btn btn-outline-primary" href={`${descarga}?formato=svg`}>
              <i className="nav-icon bi bi-qr-code" />{" "}
              Descargar QR (SVG)
            </a>
          </div>
        </div>
        <p className="text-muted small mt-2 mb-0">El QR abre {qr.url_qr}</p>
      </div>
    </div>
  );
}

function ReportesPage() {
  const [state] = useCdiPage(`web/cdi/reportes/${window.location.search}`, reportesValid);
  return renderCdi(state, (data) => ({
    title: "Reportes de Centros de Desarrollo Infantil",
    heading: "Reportes",
    breadcrumb: <Breadcrumb items={data.breadcrumb} />,
    content: <ReportesContent data={data} />,
  }));
}

// Native URL of the CDI reports screen (CDI08.02); same trailing slash.
export const cdiReportesRoute: RouteDefinition<Record<string, never>> = {
  name: "cdi-reportes",
  match: (pathname) => (pathname === "/centrodeinfancia/reportes/" ? {} : null),
  render: () => <ReportesPage />,
};
