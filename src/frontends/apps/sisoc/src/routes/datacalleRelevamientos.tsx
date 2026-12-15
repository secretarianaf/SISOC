import { RelevamientoForm } from "./datacalleRelevamientoForm";
import { RelevamientosBandeja } from "./situacionCalle/relevamientos/RelevamientosBandeja";
import { RelevamientoDetalle } from "./situacionCalle/relevamientos/RelevamientoDetalle";
import type { RouteDefinition } from "./types";

/**
 * DC01.01-DC01.03 (#2785, redesign #3060): native URLs of the DataCalle operativos. This module only routes;
 * each screen lives in its own module and renders inside the Situación de Calle shell.
 */
type Params = { id?: string; action: "list" | "detail" | "crear" | "editar" | "eliminar" };
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const OBJECT = new RegExp(`^/datacalle/relevamientos/(${UUID})/(?:(editar|eliminar)/)?$`);

// Same trailing slash and lower-case UUID as the native `<uuid:pk>`.
export const datacalleRelevamientosRoute: RouteDefinition<Params> = {
  name: "datacalle-relevamientos",
  match: (pathname) => {
    if (pathname === "/datacalle/relevamientos/") return { action: "list" };
    if (pathname === "/datacalle/relevamientos/crear/") return { action: "crear" };
    const m = OBJECT.exec(pathname);
    return m ? { id: m[1], action: (m[2] as "editar" | "eliminar" | undefined) ?? "detail" } : null;
  },
  render: ({ id, action }) => {
    if (action === "list") return <RelevamientosBandeja />;
    if (action === "detail" && id) return <RelevamientoDetalle id={id} />;
    if (action === "eliminar" && id) return <RelevamientoDetalle id={id} openDelete />;
    return <RelevamientoForm id={id} />;
  },
};
