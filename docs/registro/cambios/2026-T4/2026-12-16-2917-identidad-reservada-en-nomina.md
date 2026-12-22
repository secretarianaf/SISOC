# Cambio: la cantidad de personas con identidad reservada se carga en la nómina

## Alcance

Comedores de `Abordaje Comunitario - Línea Secos` y `Abordaje Comunitario - Línea Tradicional`, en
las pantallas Django y React.

## Comportamiento

- El campo deja de estar en Datos del Convenio (`/comedores/<id>/convenio-pnud/`) y pasa a la sección
  "Nómina" de `/comedores/<id>/nomina/` (y de la nómina por admisión): se ve el número y el botón
  "Editar" abre una ventana para cambiarlo.
- Para editarlo hace falta el mismo permiso que antes, `comedores.change_comedor`. Quien solo puede
  ver la nómina ve el número sin el botón. Para llegar a la pantalla hace falta `comedores.view_nomina`.
- No cambian las reglas: vacío equivale a 0, no puede superar a Personas Conveniadas y el tope de la
  nómina se calcula igual. No hay migración y los valores cargados se conservan.
- Si en Datos del Convenio se bajan las Personas Conveniadas por debajo de las reservadas, se sigue
  rechazando; el error ahora aparece en "Personas Conveniadas".
- La ficha del comedor sigue mostrando el dato.

## Implementación

- `IdentidadReservadaForm` en `src/backends/comedores/comedores/forms/convenio_pnud_form.py`.
- Vista `nomina_identidad_reservada` en `src/backends/comedores/comedores/views/nomina_identidad_reservada.py`:
  guarda solo esa columna. La API web la ejecuta sin cambios, como la derivación de nómina.
- Ver la nómina no crea el registro de Datos del Convenio; se crea al guardar.

Reemplaza la ubicación descripta en `2026-11-16-2917-identidad-reservada-nomina.md`.
