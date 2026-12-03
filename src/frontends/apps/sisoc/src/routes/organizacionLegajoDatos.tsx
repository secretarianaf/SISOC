/* eslint-disable react-refresh/only-export-components -- the module exports each legajo section with its validator. */
import { Fragment } from "react";
import { internal, record, text } from "./MainFrame";
import { ConvenioDatos, convenioLegajoValid, resumenValid, type ConvenioLegajo, type ConvenioResumen } from "./organizacionConvenio";

/**
 * O05.01 legajo data blocks delivered as sections: `legajo/proyectos_convenio.html` and `legajo/comedores.html`.
 * Markup, classes and texts are the native partial's; the API only sends data.
 */

/** Territorial badges separated by the whitespace the template leaves between them. */
function Territorials({ labels }: { labels: string[] }) {
  return <>{labels.map((label, i) => <Fragment key={`${label}-${i}`}>{i > 0 && " "}<span className="badge-territorial">{label}</span></Fragment>)}</>;
}

export type ProyectosConvenioRow = {
  project: { id: number; code: string; region: string | null; subzona: string; territorials: string[] };
  convenio: ConvenioLegajo | null; summary: ConvenioResumen | null; url: string | null;
};
export type ProyectosConvenioSection = {
  kind: "proyectos_convenio"; title: string; color: string; can_manage: boolean; edit_url: string | null; allows_convenio: boolean; is_tradicional: boolean; total: number;
  rows: ProyectosConvenioRow[]; legacy_region: { region: string; subzona: string } | null; territorials_sin_proyecto: string[];
};

export const proyectosConvenioSectionValid = (v: unknown): v is ProyectosConvenioSection =>
  record(v) && v.kind === "proyectos_convenio" && text(v.title) && text(v.color) && typeof v.can_manage === "boolean" && (v.edit_url === null || internal(v.edit_url)) &&
  typeof v.allows_convenio === "boolean" && typeof v.is_tradicional === "boolean" && typeof v.total === "number" &&
  Array.isArray(v.rows) && v.rows.every((r) => record(r) && record(r.project) && typeof r.project.id === "number" && text(r.project.code) &&
    (r.project.region === null || text(r.project.region)) && text(r.project.subzona) && Array.isArray(r.project.territorials) && r.project.territorials.every(text) &&
    (r.convenio === null || convenioLegajoValid(r.convenio)) && (r.summary === null || resumenValid(r.summary)) && (r.url === null || internal(r.url))) &&
  (v.legacy_region === null || (record(v.legacy_region) && text(v.legacy_region.region) && text(v.legacy_region.subzona))) &&
  Array.isArray(v.territorials_sin_proyecto) && v.territorials_sin_proyecto.every(text);

function ConvenioBadge({ row, allows }: { row: ProyectosConvenioRow; allows: boolean }) {
  if (row.convenio) {
    return row.summary?.coincide
      ? <span className="badge-status vigente">Convenio {row.convenio.number}</span>
      : <span className="badge-status por-vencer">Convenio {row.convenio.number} · revisar montos</span>;
  }
  return allows ? <span className="badge badge-pendiente">Sin cargar</span> : <span className="texto-vacio">Sin línea</span>;
}

export function ProyectosConvenioSection({ section }: { section: ProyectosConvenioSection }) {
  const { allows_convenio: allows } = section;
  return (
    <div className={`tabla-legajo card-programa card-${section.color}`} style={{ position: "relative" }}>
      {section.edit_url && <a href={section.edit_url} className="btn-edit-card" aria-label="Editar proyectos"><i className="fas fa-pen" /></a>}
      <h5 className="mb-3">
        {section.title} <span className="badge badge-gold ms-2">{section.total} Total</span>
      </h5>
      {section.rows.length > 0 ? (
        <div className="proyectos-tabla">
          <div className="proyecto-columnas" aria-hidden="true">
            <span>Código de Proyecto</span><span>Región</span><span>Subzona/Aglomerado</span><span>Territoriales/Supervisores</span><span>Convenio</span><span />
          </div>
          {section.rows.map((row) => (
            <details className="convenio-paquete proyecto-fila" key={row.project.id}>
              <summary aria-label={`Proyecto ${row.project.code}: ver datos de convenio`}>
                <span><span className="badge rounded-pill bg-primary px-3 py-2">{row.project.code}</span></span>
                <span>{row.project.region ?? <span className="badge badge-pendiente">Sin región</span>}</span>
                <span>{row.project.subzona}</span>
                <span className="proyecto-territoriales">
                  {row.project.territorials.length > 0 ? <Territorials labels={row.project.territorials} /> : <span className="badge badge-pendiente">Sin territorial/supervisor</span>}
                </span>
                <span><ConvenioBadge row={row} allows={allows} /></span>
                <span className="proyecto-flecha" aria-hidden="true"><i className="fas fa-chevron-right" /></span>
              </summary>
              <div className="convenio-cuerpo">
                {row.convenio && row.summary ? <ConvenioDatos convenio={row.convenio} summary={row.summary} tradicional={section.is_tradicional} /> : (
                  <p className="texto-vacio mt-3 mb-0">
                    {allows ? "El proyecto todavía no tiene convenio cargado." : "El convenio se carga cuando el proyecto tiene una línea de Abordaje Comunitario."}
                  </p>
                )}
                {row.url && <a href={row.url} className="btn btn-success btn-sm mt-3">{row.convenio ? "Editar convenio" : "Cargar convenio"}</a>}
              </div>
            </details>
          ))}
        </div>
      ) : (
        <p className="texto-vacio mb-0">
          No hay proyectos activos.
          {section.legacy_region && <>{" "}Región anterior de la organización: {section.legacy_region.region} / {section.legacy_region.subzona}.</>}
        </p>
      )}
      {section.territorials_sin_proyecto.length > 0 && (
        <div className="aviso-legajo mt-3 mb-0" role="note">
          <strong>Territoriales/Supervisores anteriores sin proyecto:</strong>
          {" "}asignados a la organización antes de que fueran por proyecto. Asignalos a un proyecto o quitalos en Editar organización.
          <div className="mt-2"><Territorials labels={section.territorials_sin_proyecto} /></div>
        </div>
      )}
      <p className="nota-legajo mt-2 mb-0">
        Cada proyecto pertenece a una sola línea y tiene su región, subzona/aglomerado, territoriales/supervisores y convenio. Tocá un proyecto para ver su convenio.
      </p>
    </div>
  );
}

type SpaceRow = {
  id: number; name: string; url: string; caritas: boolean; type: string; code: string | null; program: string; province: string; municipality: string;
  locality: string; address: string; referent: string | null; validation: "ok" | "no" | "pending";
};
export type ComedoresSection = { kind: "comedores"; title: string; color: string; show_code: boolean; show_program: boolean; total: number; rows: SpaceRow[] };

export const comedoresSectionValid = (v: unknown): v is ComedoresSection =>
  record(v) && v.kind === "comedores" && text(v.title) && text(v.color) && typeof v.show_code === "boolean" && typeof v.show_program === "boolean" &&
  typeof v.total === "number" && Array.isArray(v.rows) &&
  v.rows.every((r) => record(r) && typeof r.id === "number" && text(r.name) && internal(r.url) && typeof r.caritas === "boolean" && text(r.type) &&
    (r.code === null || text(r.code)) && text(r.program) && text(r.province) && text(r.municipality) && text(r.locality) && text(r.address) &&
    (r.referent === null || text(r.referent)) && ["ok", "no", "pending"].includes(r.validation as string));

function Validation({ state }: { state: SpaceRow["validation"] }) {
  if (state === "ok") return <span className="badge badge-ok"><i className="fas fa-check-circle" /> Validado</span>;
  if (state === "no") return <span className="badge badge-no"><i className="fas fa-times-circle" /> No Validado</span>;
  return <span className="badge badge-pendiente"><i className="fas fa-clock" /> Pendiente</span>;
}

export function ComedoresSection({ section }: { section: ComedoresSection }) {
  return (
    <div className={`tabla-legajo card-programa card-${section.color}`}>
      <h5 className="mb-3">
        <span>{section.title}</span> <span className="badge badge-gold ms-2">{section.total} Total</span>
      </h5>
      {section.rows.length > 0 ? (
        <div className="table-responsive">
          <table className="table table-sm">
            <thead>
              <tr>
                <th>Nombre</th><th>Tipo</th>
                {section.show_code && <th>Código de Proyecto</th>}
                {section.show_program && <th>Programa</th>}
                <th>Ubicación</th><th>Dirección</th><th>Referente</th><th>¿Fue Validado?</th><th className="text-end">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {section.rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <a href={row.url} className="enlace-dorado">{row.name}</a>
                    {row.caritas && <>{" "}<span className="badge ms-1 badge-caritas"><i className="fas fa-heart" /> CARITAS</span></>}
                  </td>
                  <td>{row.type}</td>
                  {section.show_code && <td>{row.code ? <span className="badge rounded-pill bg-primary px-3 py-2">{row.code}</span> : "-"}</td>}
                  {section.show_program && <td>{row.program}</td>}
                  <td>
                    <div className="small-ubicacion">{row.province}</div>
                    <div className="small-ubicacion-sub">{row.municipality} / {row.locality}</div>
                  </td>
                  <td>{row.address}</td>
                  <td>{row.referent ?? "-"}</td>
                  <td><Validation state={row.validation} /></td>
                  <td className="text-end"><a href={row.url} className="btn btn-sm accion-ver"><i className="fas fa-eye" /> Ver</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="texto-vacio mb-0">No hay comedores asociados en este programa.</p>}
    </div>
  );
}
