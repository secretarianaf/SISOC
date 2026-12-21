# Cambio: pantallas canónicas de Celiaquía dentro del marco de SISOC (#3096)

## Problema

Después del deploy a HML, QA reportó defectos visuales en `/celiaquia/expedientes/`, `/celiaquia/cupos/` y `/celiaquia/expedientes/<id>/` ([#3096](https://github.com/secretarianaf/SISOC/issues/3096)).

Desde #2785, React sirve esas URLs clásicas (`canonical_shell.canonical_screen`). Había dos causas:

1. `App.tsx` montaba las pantallas canónicas **sin marco**: no tenían encabezado, menú ni fondo del tema. Solo el Reporte (`/reporter-provincias/`) usaba `AppShell`.
2. Cupos, Detalle, Alta/Edición y el Listado tenían CSS escrito a mano que imitaba Bootstrap, con colores fijos. Eso contradice la regla del front v2 de que las apps no redefinen colores. Así quedaban botones nativos, una lista `dt/dd` con la sangría del navegador y encabezados de tabla negros.

## Decisión

Las pantallas siguen en React (opción B del issue, elegida por el usuario). La otra alternativa era volver a los templates Django en esas URLs.

## Qué cambió

- **Marco.** Todas las pantallas canónicas, Reporte incluido, se muestran dentro de `AppShell` con el tema legacy (`App.tsx`, `CanonicalShell`). En el avatar se ven las iniciales de la sesión.
- **Menú del módulo.** `seccionesCanonicas()` (`navegacion.ts`) enlaza Expedientes, Cupos y Reporte, y oculta lo que los `accesos` de la sesión no permiten.
  - Cada enlace recarga la página completa, así Django autoriza cada URL y la app elige la pantalla al arrancar.
  - Para eso, `NavNode` de `@sisoc/ui` suma el campo opcional `reloadDocument`. Las apps que no lo usan no cambian.
- **Pantallas.** Cupos (tablero y provincia), Detalle del expediente (con `expedienteDetalle/*`), Alta/Edición y Listado pasan a componentes MUI y tokens del tema, como `PagosScreens.tsx`.
  - Se eliminaron todos los `<style>` y los colores fijos.
  - Los títulos usan el mismo tamaño (`h5`) en todas las pantallas.
  - Pagos y Tablero ya usaban MUI. Solo cambió su raíz, que dejó de ser un `<main>` propio, para no anidarlo dentro del marco.
- **Sin cambios:** datos, endpoints, permisos, textos visibles y nombres accesibles. Las vistas Django y la v2 (`/v2/celiaquia/`) no cambian.

### Diferencias menores de comportamiento

- Los modales de Cupos y Detalle son ahora `Dialog` de MUI:
  - Al abrirse, el foco va al diálogo y no al botón «×».
  - El fondo queda `aria-hidden` mientras el diálogo está abierto.
- El selector «Agregar técnico» del listado ya no muestra un rótulo visible. Su nombre accesible sigue siendo «Técnico para expediente N».

## Verificación

- Tests nuevos (RED observado antes del cambio):
  - `src/test/canonicalShell.test.tsx`: marco con un único `<main>`, menú filtrado por accesos e iniciales.
  - Test de `Sidebar.test.tsx`: un ítem con `reloadDocument` no lo intercepta el router.
- Vitest de `apps/celiaquia`: 26 archivos, 299 tests pasaron. `npm run typecheck` sin errores. ESLint sin errores; los 10 avisos `react-refresh/only-export-components` son del mismo tipo que ya existía.
- Recorrido en el navegador de Orca:
  - Se usó Vite con proyecciones JSON sintéticas, no con Django. El servidor de prueba se ejecutó fuera del repo.
  - Se revisaron escritorio (1440 px) y móvil (390 px), y la navegación con teclado en Cupos.
  - Capturas en [`capturas/3096/`](capturas/3096/).

## Límites

- No se probó contra Django ni con datos reales; falta el recorrido en HML.
- `AppShell` oculta el menú lateral por debajo de 900 px y no tiene botón para abrirlo. Es una limitación del marco compartido que ya tenía el Reporte.
- El menú es el del módulo, no el menú completo de SISOC.
- Los colores del gráfico de Tablero (`TableroScreen.tsx`) siguen fijos; quedaron fuera de este cambio.
