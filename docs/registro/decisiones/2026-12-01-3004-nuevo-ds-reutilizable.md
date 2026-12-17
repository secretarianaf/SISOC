# 2026-12-01 - Nuevo DS SISOC como entrada reutilizable de @sisoc/ui

## Estado
Aceptada para la migración de Celiaquía (#3004). La propuso el agente que implementó el issue; la confirmación del equipo queda en la revisión del PR.

## Contexto
El issue #3004 pide migrar Celiaquía a la nueva UI y que lo construido sirva para los demás módulos, que migrarán más adelante. En `@sisoc/ui` ya convivían dos temas (`theme.ts` con `getTheme`, usado por VPSL e INET, y `theme.celiaquia.ts` con `buildTheme`) y dos shells (`V2Layout` y `AppShell`). `theme.ts` tiene el mismo juego de colores que el `theme.ts` v5 del DS del Drive, y `apps/inet/AGENTS.md` pide no tocar `theme.ts` ni `layout.tsx` sin coordinarlo. Las pantallas canónicas de Celiaquía, montadas sobre URLs de Django (`/celiaquia/...`, `/reporter-provincias/`), usan el tema y los componentes legacy.

## Decision
- El DS vive en una entrada propia, `@sisoc/ui/ds` (`src/frontends/packages/ui/src/ds/`), sin conocimiento de ningún módulo: provider de tema, shell y composiciones del núcleo.
- El tema es `getTheme(mode)` de `theme.ts`, sin modificarlo.
- Lo propio de cada módulo (estados, permisos por rol, filas de tabla) queda en la app (`apps/celiaquia/src/dominio/`, `componentes/`).
- `/v2/celiaquia/` usa el DS. Las pantallas canónicas conservan `ThemeProvider`, `AppShell` y `ReporteCanonicoPage` sin cambios visuales.

## Consecuencias
- Otro módulo adopta el DS cambiando su provider y su shell, sin tocar INET ni VPSL.
- Mientras haya pantallas canónicas, conviven en el paquete el DS y los componentes legacy con nombres repetidos; la entrada separada evita el choque.
- `theme.celiaquia.ts` y el `AppShell` legacy se pueden retirar cuando las pantallas canónicas migren o se apaguen.

## Referencias
- `docs/registro/cambios/2026-T4/2026-12-01-3004-celiaquia-nuevo-ds.md`
- `docs/implementaciones/frontend_v2.md`, sección 4 (Nuevo DS SISOC)
- `src/frontends/packages/ui/docs/README-ds.md`
