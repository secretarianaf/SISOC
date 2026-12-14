/* eslint-disable react-refresh/only-export-components -- the unit surface is this route module; the screen lives in situacionCalle/relevamientos. */
import { CasoFicha } from "./situacionCalle/relevamientos/CasoFicha";
import type { RouteDefinition } from "./types";

export { casoValid, type CasoData } from "./situacionCalle/relevamientos/CasoFicha";

const CASO = /^\/datacalle\/casos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/$/;

// Native URL of the case ficha (DC02.01); lower-case UUID as `<uuid:pk>`.
export const datacalleCasosRoute: RouteDefinition<{ id: string }> = {
  name: "datacalle-casos",
  match: (pathname) => {
    const m = CASO.exec(pathname);
    return m ? { id: m[1] } : null;
  },
  render: ({ id }) => <CasoFicha id={id} />,
};
