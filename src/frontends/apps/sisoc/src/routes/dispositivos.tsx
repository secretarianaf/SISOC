/* eslint-disable react-refresh/only-export-components -- the unit surface is this route module; its screens and validators live here with the route. */
import { DispositivosBandeja, listValid } from "./situacionCalle/dispositivos/DispositivosBandeja";
import { DispositivoLegajo, detailValid } from "./situacionCalle/dispositivos/DispositivoLegajo";
import { Mapa } from "./dispositivosMapa";
import { renderCdf, useCdfPage } from "./cdfFrame";
import type { RouteDefinition } from "./types";

/**
 * DS02.01 (contract DS01-DS02, #2785): `dispositivos_list.html` and
 * `dispositivos_detail.html` on their native URLs. Data comes projected from
 * the native views through `/api/web/dispositivos/` (G1 v1).
 */
const API = "web/dispositivos/";


// --- List -------------------------------------------------------------------

export { listValid, type DispositivosListData } from "./situacionCalle/dispositivos/DispositivosBandeja";
export { mapLink } from "./dispositivosShared";

function DispositivosList() {
  const state = useCdfPage(`${API}listado/${window.location.search}`, listValid);
  // The bandeja shows the server messages as snackbars, so the legacy toast list gets none.
  const view = state.status === "ready" ? { ...state, data: { ...state.data, messages: [] } } : state;
  return renderCdf(view, () => ({
    title: "Dispositivos",
    breadcrumb: null,
    content: state.status === "ready" ? <DispositivosBandeja data={state.data} /> : null,
  }));
}

// --- Detail -----------------------------------------------------------------

export { detailValid, type DispositivoDetailData } from "./situacionCalle/dispositivos/DispositivoLegajo";

function DispositivoDetail({ id }: { id: string }) {
  const endpoint = `${API}${id}/`;
  const state = useCdfPage(endpoint, detailValid);
  // The legajo shows the server messages as snackbars, so the legacy toast list gets none.
  const view = state.status === "ready" ? { ...state, data: { ...state.data, messages: [] } } : state;
  return renderCdf(view, () => ({
    title: state.status === "ready" ? state.data.nombre_institucion : "Dispositivo",
    breadcrumb: null,
    backHref: "/dispositivos/",
    content: state.status === "ready" ? <DispositivoLegajo data={state.data} endpoint={endpoint} /> : null,
  }));
}

// --- Route ------------------------------------------------------------------

type DispositivosParams = { id?: string; mapa?: boolean };

// Native URLs of the Dispositivos list, legajo (DS02.01) and map (DS01.01); same trailing slash.
export const dispositivosRoute: RouteDefinition<DispositivosParams> = {
  name: "dispositivos",
  match: (pathname) => {
    if (pathname === "/dispositivos/") return {};
    if (pathname === "/dispositivos/mapa/") return { mapa: true };
    const detail = /^\/dispositivos\/([1-9]\d*)\/$/.exec(pathname);
    return detail ? { id: detail[1] } : null;
  },
  render: ({ id, mapa }) => (mapa ? <Mapa /> : id ? <DispositivoDetail id={id} /> : <DispositivosList />),
};
