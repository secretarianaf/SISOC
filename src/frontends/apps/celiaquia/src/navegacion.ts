import { createElement } from "react";
import RestaurantIcon from "@mui/icons-material/Restaurant";
import type { NavSection } from "@sisoc/ui";
import type { DsNavItem } from "@sisoc/ui/ds";

/**
 * Prefijo con el que Django publica esta app. Lo consume `BrowserRouter` como
 * `basename`.
 *
 * **Los href de abajo NO lo llevan**: React Router antepone el basename solo,
 * y repetirlo generaba `/v2/celiaquia/v2/celiaquia/expedientes`.
 */
export const BASE = "/v2/celiaquia";
export const CANONICAL_REPORT_PATH = "/reporter-provincias/";

export const seccionesReporteCanonico: NavSection[] = [
  {
    label: "Celiaquía",
    esModulos: true,
    items: [{ label: "Reporte", href: CANONICAL_REPORT_PATH }],
  },
];

/**
 * Sidebar of the DS shell: section > module > tasks (3 levels).
 *
 * Every `to` must match a route declared in `App.tsx`; `src/test/navegacion.test.ts`
 * checks it (a link without a route fell into `*` and looked like a dead menu).
 * Tasks the person cannot open are hidden using `accesos` from the session; while
 * the session loads every task shows, and the server still guards each route.
 */
export type AccesosNavegacion = { expedientes: boolean; cupos: boolean; reporte: boolean };

export const navegacion = (accesos?: AccesosNavegacion): DsNavItem[] => {
  const candidatas = [
    { label: "Expedientes", to: "/expedientes", visible: accesos?.expedientes ?? true },
    { label: "Cupos por provincia", to: "/cupos", visible: accesos?.cupos ?? true },
    { label: "Reporte", to: "/reporte", visible: accesos?.reporte ?? true },
  ];
  const tareas: DsNavItem[] = candidatas
    .filter((tarea) => tarea.visible)
    .map(({ label, to }) => ({ label, to }));
  return [
    {
      label: "Módulos",
      children: [
        {
          label: "Celiaquía",
          // Provisional module icon (modulo-celiaquia.md, "Pendientes").
          icon: createElement(RestaurantIcon),
          children: tareas,
        },
      ],
    },
  ];
};
