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

/**
 * Sidebar of the canonical screens (legacy URLs served by React inside
 * `AppShell`). Each link is a full page load: Django serves and guards every
 * canonical URL, and this app picks the screen from the URL at startup.
 * Links the session cannot open are hidden; while it loads every link shows.
 */
export const seccionesCanonicas = (accesos?: AccesosNavegacion): NavSection[] => {
  const candidatas = [
    { label: "Expedientes", href: "/celiaquia/expedientes/", visible: accesos?.expedientes ?? true },
    { label: "Cupos", href: "/celiaquia/cupos/", visible: accesos?.cupos ?? true },
    { label: "Reporte", href: CANONICAL_REPORT_PATH, visible: accesos?.reporte ?? true },
  ];
  return [
    {
      label: "Celiaquía",
      esModulos: true,
      items: candidatas
        .filter((item) => item.visible)
        .map(({ label, href }) => ({ label, href, reloadDocument: true })),
    },
  ];
};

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
    { label: "Dashboard de cupos", to: "/cupos", visible: accesos?.cupos ?? true },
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
