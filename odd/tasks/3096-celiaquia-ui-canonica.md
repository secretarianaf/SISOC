# Celiaquía: canonical React screens inside the SISOC shell (#3096)
Objective: fix the visual defects reported in https://github.com/secretarianaf/SISOC/issues/3096 on the canonical Celiaquía URLs served by React. Branch `fix/3096-celiaquia-ui-canonica` from `origin/development`. Delivery: work-unit commits, PR to `development` when the user asks. Runner: Vitest (`src/frontends/apps/celiaquia`, `npx vitest run`), typecheck `npm run typecheck` from `src/frontends`.

## Specs

- S1. Every canonical screen (`/celiaquia/expedientes/`, `/celiaquia/expedientes/nuevo/`, `/celiaquia/expedientes/<id>/`, `/celiaquia/expedientes/<id>/editar/`, `/celiaquia/cupos/`, `/celiaquia/cupos/provincia/<id>/`, `/celiaquia/tablero/`, `/celiaquia/pagos/provincia/<id>/`, `/celiaquia/pagos/expediente/<id>/`) renders inside `AppShell` from `@sisoc/ui` (header, sidebar, footer, theme background), like `/reporter-provincias/` already does. User decision (L2): option "B. Mantener React y envolver cada pantalla canónica en `AppShell` (el tema legacy, como ya hace el Reporte), reemplazando el CSS a mano por componentes MUI."
- S2. The canonical sidebar links to the canonical URLs (Expedientes, Cupos, Reporte), hides the ones the session `accesos` deny, and navigates with a full page load so Django guards every URL.
- S3. Cupos (dashboard and provincia), Expediente detalle (with `expedienteDetalle/*`), Expediente alta/edición and the expedientes list replace their hand-written `<style>` blocks and hard-coded colors with MUI components and theme tokens, following `canonical/PagosScreens.tsx`. Data, endpoints, permissions, texts and accessible names stay the same.
- S4. Existing Vitest suites stay green; desktop and mobile screenshots of each touched screen.

## Tasks

- T1 [S1,S2] shell + canonical navigation — inline — done `222938eb4` (RED/GREEN: canonicalShell.test.tsx, Sidebar.test.tsx)
- T2 [S3] CuposScreens to MUI — delegated (parallel unit) — done `da97ca5e7`
- T3 [S3] ExpedienteDetalleScreen + expedienteDetalle/* to MUI — delegated (parallel unit) — done `f9044e760`
- T4 [S3] ExpedienteFormScreens + canonicalExpedientes to MUI — delegated (parallel unit) — done `6302b77c8`
- T5 [S4] seam check, screenshots, docs/registro, PR — inline — in progress

Route evidence: T2-T4 are independent units with disjoint files, 300-1200 changed lines each, launched together (Writer trigger a).

## Log

- L1 (2026-12-21, user): "https://github.com/secretarianaf/SISOC/issues/3096 fijate que me reportan errores esteticos en los cambios de UI que hice del modulo de celiaquia"
- L2 (2026-12-21, user): "B"
- L3: Root cause: `App.tsx` returns canonical screens without any shell (only the report uses `AppShell`), and Cupos/Detalle/Form/List carry hand-written Bootstrap-like CSS with hard-coded colors. Issue image 1 URL is truncated in the issue body.
- L4: Baseline `npx vitest run` on `08bf6332b`: 25 files, 296 tests passed.
- L5: Seam check after T2-T4: vitest 26 files / 299 passed; typecheck 0 errors; eslint 0 errors (10 pre-existing-type warnings). Browser review (Vite + synthetic JSON, Orca) found and fixed inline: tecnico select label overlap, h4/h5 title mismatch, detail dl stretched in grid, breadcrumb separator/link style mismatch. Screenshots in docs/registro/cambios/2026-T4/capturas/3096/. Not verified against Django/HML.
