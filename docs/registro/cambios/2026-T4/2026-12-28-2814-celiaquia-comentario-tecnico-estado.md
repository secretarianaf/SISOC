# Celiaquía: el comentario técnico se guarda y se ve al instante

## Alcance

Issue #2814: en el detalle del expediente (`/celiaquia/expedientes/<id>/`) se
podía completar un comentario técnico que después no quedaba guardado.

## Causa

- La revisión de Nación, incluidos los comentarios técnicos, empieza con el
  expediente en ASIGNADO (regla N2.1, ver
  `docs/registro/cambios/2026-T4/2026-12-03-3004-celiaquia-reglas-definidas.md`).
  El servidor la aplicaba, pero la pantalla ofrecía "Agregar" en cualquier estado.
- En la pantalla clásica el motivo del rechazo se mostraba en la página, tapado
  por el modal: parecía que Guardar no hacía nada.
- En la pantalla React el comentario se guardaba, pero la lista no se volvía a
  pedir: seguía en "Sin comentarios técnicos" hasta recargar la página.

## Qué cambia

- "Agregar" aparece solo en ASIGNADO, PROCESO_DE_CRUCE y CRUCE_FINALIZADO, en la
  pantalla React y en la clásica. Se hizo como Aprobar, Subsanar y Rechazar, que
  ya usaban `ESTADOS_REVISION_NACION`.
- Si el servidor rechaza el alta, la pantalla clásica muestra el motivo dentro
  del modal y conserva lo cargado.
- La lista de la pantalla React se actualiza después de guardar
  (`src/frontends/apps/celiaquia/src/canonical/expedienteDetalle/LegajoDetalle.tsx`).

La regla de negocio no cambia. No hay modelos, migraciones, permisos ni settings
nuevos.

## Verificación

`src/backends/celiaquia/celiaquia/tests/test_canonical_expediente_detail.py`
comprueba, para cada estado, que las dos pantallas ofrecen el botón solo si el
servidor acepta el alta.
`src/frontends/apps/celiaquia/src/canonical/ExpedienteDetalleScreen.test.tsx`
comprueba que el comentario aparece al guardar, sin recargar.
