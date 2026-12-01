# Cambio: Celiaquía v2 sobre el Nuevo DS SISOC (#3004)

## Alcance
Migración de la UI de `/v2/celiaquia/` al Nuevo DS SISOC (documentación del DS en `src/frontends/packages/ui/docs/` y `src/frontends/apps/celiaquia/docs/modulo-celiaquia.md`, versión 8). Alcance acordado: solo UI sobre la API actual, más un endpoint de sesión de solo lectura. La fuente visual es el archivo de Figma "Nuevo DS SISOC" (secciones Celiaquía · Modo claro y Modo oscuro); el texto de los `.md` define el comportamiento.

- DS reutilizable: `src/frontends/packages/ui/src/ds/` (entrada `@sisoc/ui/ds`). Ver la decisión `docs/registro/decisiones/2026-12-01-3004-nuevo-ds-reutilizable.md`.
- Sesión: `GET api/celiaquia/sesion/` en `src/backends/celiaquia/celiaquia/api_views.py` (`SesionView`), con el rol de `scope.rol_celiaquia` y la misma precedencia que `scope_expedientes`; la provincia y los accesos salen de `scope.provincia_de_sesion` y `api_permissions.accesos_celiaquia`.
- Bandeja y reporte (después de la revisión del PR): el listado acepta `id` y trae `equipo_tecnico`, `legajos_a_subsanar` y `legajos_subsanados`; `GET expedientes/conteos/` (por estado) y `GET expedientes/exportar/` (Excel de la bandeja filtrada) usan la misma base acotada por rol; `GET reporte/exportar/` entrega solo el resumen agregado, sin datos personales (`services/exportacion_service.py`). Las celdas de texto se neutralizan contra la inyección de fórmulas y los conteos excluyen legajos dados de baja.
- Reglas del módulo: `src/frontends/apps/celiaquia/src/dominio/` (`estados.ts`, `permisos.ts`, `proximoPaso.ts`, `sesion.ts`).
- Pantallas: bandeja por rol (`pages/ExpedienteListPage.tsx`), detalle de expediente (`pages/ExpedienteDetailPage.tsx`, `componentes/detalle/`), legajo como página propia (`pages/LegajoPage.tsx`, `componentes/legajo/`, ruta `expedientes/:id/legajos/:legajoId`), nuevo expediente y registros con errores (`pages/ExpedienteFormPage.tsx`, `componentes/RegistrosErroneos.tsx`), cupos y reporte (`pages/CupoDashboardPage.tsx`, `pages/CupoProvinciaPage.tsx`, `pages/ReportePage.tsx`).

## Comportamiento
- `/v2/celiaquia/` usa el shell del DS según Figma: header con el logo SISOC, avatar con iniciales y modo claro u oscuro; sidebar con "Tus módulos", secciones con íconos, toda la cadena seleccionada en ámbar y Cerrar sesión al pie; footer con el logo del Ministerio. La navegación se filtra por los accesos de la sesión.
- Cada página lleva VOLVER y sus acciones en la misma fila, el ícono del programa y un subtítulo.
- Cada rol ve su bandeja (Mis expedientes, Bandeja de Subsecretaría, Mis expedientes asignados) con barra de filtros, conteo de resultados y solo las acciones que el servidor acepta; los chips rápidos ("Asignado · 2") son solo de Coordinación, como en Figma.
- El detalle muestra el aviso de próximo paso por rol y estado, registros con errores, cupo, Datos generales en tres grupos (con el equipo técnico) y la tabla de legajos con resumen. El legajo es una página con las acciones de revisión en el encabezado y una tarjeta por sección: estado en cinco dimensiones, historial de subsanación, comentarios técnicos (con alta), documentación y datos personales.
- Dashboard de cupos entra directo con selector de provincia (incluye las que no tienen cupo, para configurarlo) y el panel Personas en el cupo; el reporte v2 es el resumen de Figma (Provincia, Período, cuatro tarjetas, tres grupos de barras). Ambas decisiones las tomó el usuario.
- Las acciones confirman con Snackbar abajo a la izquierda, con los textos de la documentación.
- Permisos alineados con el servidor cuando la documentación difiere: Subir Excel de cruce solo para el equipo técnico (el endpoint `cruce` exige técnico asignado) y Excel original solo para Coordinación (`excel_masivo`).
- Asignar equipo técnico es selección simple y solo desde la bandeja: el backend mantiene un técnico activo por expediente. No se ofrece Quitar asignación, para cumplir N5.
- Provincia no ve el bloque de cupo del detalle: el endpoint exige `view_cupo_dashboard`, que los perfiles provinciales no tienen.
- Las pantallas canónicas (`/celiaquia/...`, `/reporter-provincias/`) no cambian: siguen con el tema legacy y `ReporteCanonicoPage`.
- No se dibujan, por falta de backend o de datos: estado Finalizado, Finalizar, Reabrir y Reprocesar cruce, campanita de Novedad, Corregir evaluación, Editar datos del legajo, Ver familias, asignación múltiple, Buscar IDs de localidades antes de crear, lista de espera por persona, nombre del Excel original, procesamiento y PRD, datos personales completos e hijos a cargo. Pagos queda fuera del alcance del DS.

## Verificación
Local, en la rama `juanikitro/migraci-n-ui-celiaqu-a`:
- `npx vitest run apps/celiaquia packages` (desde `src/frontends`): 42 archivos, 349 tests aprobados.
- `npm run typecheck`: sin errores. `npx eslint apps/celiaquia/src packages/ui/src`: 0 errores.
- `npm run api:check`: contrato OK para `openapi.celiaquia.yaml` y `openapi.inet.yaml`. Los tres esquemas OpenAPI se regeneraron como en CI (`USE_SQLITE_FOR_TESTS=1`) y coinciden con los del repo.
- `pytest src/backends/celiaquia/celiaquia/tests` en contenedor: 685 aprobados, incluidos los 9 nuevos de `test_api_sesion.py` (primero fallaron y después pasaron).
- Recorrido en navegador con los tres roles, en modo claro y oscuro, escritorio y mobile, sobre MySQL local con datos sintéticos. Ese recorrido encontró y corrigió: el campo Detalle que aparecía en error al abrir Pedir subsanación, el bloque de equipo técnico visible para Provincia y la superficie de las tablas fuera de una tarjeta.
- Validación contra Figma: la sección oscura se exportó una vez y se recortó en sus 62 pantallas; cuatro comparadores listaron diferencias por área y se corrigieron. Se armaron 13 comparaciones lado a lado (Figma e implementación, modo oscuro) de las pantallas principales. El asiento de Figma (solo lectura) tiene poca cuota de MCP: algunos componentes (Snackbar, BarRow, NextStepAlert) se compararon solo por imagen, sin valores exactos.
- Revisión del PR #3011 en dos ejes (estándares y spec) y verificación independiente del backend nuevo: se corrigieron todos los hallazgos (subsanación sin reintentos duplicados, legajo por id, un solo pedido de conteos, roles en una sola definición, color del avatar por token, inyección de fórmulas, legajos de baja en conteos). Después del merge con `development`: 2458 tests de front, 851 de Celiaquía, pylint 10/10.
- No corrieron: CI, `pytest -m mysql_compat`, e2e de Playwright (no hay suite de Celiaquía) ni auditoría automática de contraste.
