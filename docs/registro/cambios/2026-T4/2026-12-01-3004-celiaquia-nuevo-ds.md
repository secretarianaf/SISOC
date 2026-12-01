# Cambio: Celiaquía v2 sobre el Nuevo DS SISOC (#3004)

## Alcance
Migración de la UI de `/v2/celiaquia/` al Nuevo DS SISOC (documentación del DS en `src/frontends/packages/ui/docs/` y `src/frontends/apps/celiaquia/docs/modulo-celiaquia.md`, versión 8). Alcance acordado: solo UI sobre la API actual, más un endpoint de sesión de solo lectura.

- DS reutilizable: `src/frontends/packages/ui/src/ds/` (entrada `@sisoc/ui/ds`). Ver la decisión `docs/registro/decisiones/2026-12-01-3004-nuevo-ds-reutilizable.md`.
- Sesión: `GET api/celiaquia/sesion/` en `src/backends/celiaquia/celiaquia/api_views.py` (`SesionView`), con el rol de `scope.rol_celiaquia` y la misma precedencia que `scope_expedientes`.
- Reglas del módulo: `src/frontends/apps/celiaquia/src/dominio/` (`estados.ts`, `permisos.ts`, `proximoPaso.ts`, `sesion.ts`).
- Pantallas: bandeja por rol (`pages/ExpedienteListPage.tsx`), detalle de expediente y legajo (`pages/ExpedienteDetailPage.tsx`, `componentes/detalle/`), nuevo expediente y registros con errores (`pages/ExpedienteFormPage.tsx`, `componentes/RegistrosErroneos.tsx`), cupos y reporte (`pages/CupoDashboardPage.tsx`, `pages/CupoProvinciaPage.tsx`, `pages/ReportePage.tsx`).

## Comportamiento
- `/v2/celiaquia/` usa el shell del DS: header con modo claro u oscuro y menú del avatar con nombre y rol, sidebar de tres niveles con Cerrar sesión al pie y navegación filtrada por los accesos de la sesión.
- Cada rol ve su bandeja (Mis expedientes, Bandeja de Subsecretaría, Mis expedientes asignados), los chips rápidos de estado y solo las acciones que el servidor acepta.
- El detalle muestra el aviso de próximo paso por rol y estado, la barra de acciones con una sola acción principal, el cupo, los datos generales y la tabla de legajos. El legajo muestra sus cinco dimensiones, la comparación RENAPER y los diálogos de decisión.
- Las acciones confirman con Snackbar abajo a la izquierda, con los textos de la documentación.
- Permisos alineados con el servidor cuando la documentación difiere: Subir Excel de cruce solo para el equipo técnico (el endpoint `cruce` exige técnico asignado) y Excel original solo para Coordinación (`excel_masivo`).
- Asignar equipo técnico es selección simple: el backend mantiene un técnico activo por expediente. No se ofrece Quitar asignación, para cumplir N5.
- Las pantallas canónicas (`/celiaquia/...`, `/reporter-provincias/`) no cambian: siguen con el tema legacy y `ReporteCanonicoPage`.
- No se dibujan, por falta de backend: estado Finalizado, Finalizar y Reabrir, campanita de Novedad, Corregir evaluación, Editar datos del legajo, Agregar comentario técnico, la lista de espera por persona y la fecha "Desde" del cupo. Pagos queda fuera del alcance del DS.

## Verificación
Local, en la rama `juanikitro/migraci-n-ui-celiaqu-a`:
- `npx vitest run apps/celiaquia packages` (desde `src/frontends`): 40 archivos, 301 tests aprobados.
- `npm run typecheck`: sin errores. `npx eslint apps/celiaquia/src packages/ui/src`: 0 errores.
- `npm run api:check`: contrato OK para `openapi.celiaquia.yaml` y `openapi.inet.yaml`. Los tres esquemas OpenAPI se regeneraron como en CI (`USE_SQLITE_FOR_TESTS=1`) y coinciden con los del repo.
- `pytest src/backends/celiaquia/celiaquia/tests` en contenedor: 685 aprobados, incluidos los 9 nuevos de `test_api_sesion.py` (primero fallaron y después pasaron).
- Recorrido en navegador con los tres roles, en modo claro y oscuro, escritorio y mobile, sobre MySQL local con datos sintéticos. Ese recorrido encontró y corrigió: el campo Detalle que aparecía en error al abrir Pedir subsanación, el bloque de equipo técnico visible para Provincia y la superficie de las tablas fuera de una tarjeta.
- No corrieron: CI, `pytest -m mysql_compat`, e2e de Playwright (no hay suite de Celiaquía) ni auditoría automática de contraste.
