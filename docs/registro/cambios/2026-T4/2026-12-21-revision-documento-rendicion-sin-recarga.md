# Guardar la revisión de un documento de la rendición no recarga la página

## Qué cambia

En el detalle de la rendición mensual, pantalla Django y React:

- Guardar «Validar» o «A subsanar» en un documento ya no recarga la página.
  La fila se actualiza en el lugar: badge de la columna Estado, observación
  guardada y mensaje «Selección guardada. Se confirmará al finalizar la
  revisión.». El selector y la observación siguen editables.
- La recarga al volver del visor («Ver») vuelve a funcionar después de guardar
  revisiones, así que el control de lectura («Visualizado») se actualiza al
  volver.

## Por qué

El flujo esperado es ver primero el documento y después elegir su estado. La
recarga al guardar (#2751, #2642) era innecesaria. Además, la recarga al
volver del visor consideraba «sin guardar» cualquier selector con valor. Desde
#2642 el selector conserva la selección guardada, así que, con una sola
revisión guardada, la página dejaba de actualizar la lectura y el documento
seguía como «Sin visualizar».

## Decisiones

- Sin cambios de reglas: Validar/A subsanar sigue guardando un borrador que
  solo se confirma con «Finalizar Revisión». El POST y su respuesta no cambian.
- Para saber si hay algo sin guardar, se compara cada selector y cada
  observación con lo guardado (`data-estado-guardado` y
  `data-observaciones-guardadas`), en vez de con el valor vacío. Si hay un
  cambio sin guardar, la recarga al volver del visor se sigue postergando para
  no perderlo.
- La fila se dibuja con la misma correspondencia de badge que el template y
  `_badge_estado` de `web_api_rendicion_detalle.py`.

## Despliegue

Sin migraciones, permisos ni settings nuevos.
