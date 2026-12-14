/**
 * Nuevo DS SISOC: public surface for any v2 module (`@sisoc/ui/ds`).
 *
 * Separate entry point on purpose: several names (StateChip, StatCard,
 * PageHeader, FilterChipGroup) also exist in the legacy `@sisoc/ui` root, which
 * the canonical screens still use. A module migrates by importing from here.
 * See `packages/ui/docs/README-ds.md` and `README-componentes-ds.md`.
 */
export { DsThemeProvider, useDsColorMode, DS_COLOR_MODE_KEY } from "./DsThemeProvider";
export * from "./layout";
export * from "./components";
