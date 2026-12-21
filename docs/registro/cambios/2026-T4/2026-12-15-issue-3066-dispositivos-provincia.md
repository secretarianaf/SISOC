# Cambio: el formulario de Dispositivos conserva Provincia, Municipio y Localidad (#3066)

## Alcance

En homologación, `/dispositivos/crear` y `/dispositivos/<id>/editar` no registraban la provincia
elegida en el desplegable, y por eso no se podía guardar el formulario.

Se corrigió la pantalla React del formulario (`src/frontends/apps/sisoc/src/routes/dispositivoForm.tsx`)
en la rama `homologacion`. La versión rediseñada de `development` (Nuevo DS, #3060) no tiene la falla.

## Causa

- Provincia, Municipio y Localidad son selects controlados por estado de React.
- Al elegir una opción, el navegador dispara `input` antes de `change`.
- El `onInput` del `<form>` llamaba a `recalcular()`, que actualiza estado y vuelve a renderizar.
- Ese render devolvía al select el valor controlado anterior (vacío) antes de que corriera su `onChange`.
  Cuando llegaba `change`, el valor ya era `""` y la elección se perdía.

Se reprodujo en un entorno local aislado (Docker, SQLite, usuario y geografía sintéticos) con el
build de `homologacion` y entrada real de teclado: el evento `change` llegaba con valor vacío.

## Comportamiento

- `onInput` ignora los selects: su `onChange` ya recalcula el progreso y las condiciones.
- Los campos de texto siguen validando y recalculando en `input`, igual que antes.
- Elegir Provincia carga los municipios; Municipio, las localidades; los tres valores quedan elegidos
  y se envían al guardar.

## Verificación

- Test nuevo en `dispositivoForm.test.tsx`: simula el orden del navegador (`input` y después `change`)
  en los tres selects. Falló antes del cambio (RED) y pasa después (GREEN).
- `vitest run apps/sisoc`: 2026 tests pasan. `PendingSurvey.test.tsx` no carga en ese contenedor porque
  lee un archivo del backend fuera de la carpeta montada; no tiene relación con este cambio.
- `eslint` y `tsc --noEmit` sin errores.
- Navegador (Orca, local): con teclado, Provincia, Municipio y Localidad quedan elegidos; al enviar,
  el servidor no marca errores en esos tres campos y los conserva.
- No se verificó en homologación ni un guardado completo con todos los campos obligatorios.
