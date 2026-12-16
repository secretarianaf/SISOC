# Cambio: campos obligatorios en el formulario de actividades del espacio

## Alcance

Formulario de alta y edición de actividades de los comedores de Abordaje Comunitario (PNUD):
`/comedores/<id>/actividades/crear/` y `/comedores/<id>/actividades/<id>/editar/`, en la pantalla
Django y en la de React.

## Comportamiento

- Para guardar, tanto en el alta como en la edición, son obligatorios **Categoría**, **Actividad**,
  **Número de personas** y **Vigencia en meses**. Antes solo se exigía Actividad.
- Los cuatro campos muestran un asterisco. Si falta alguno, no se guarda nada y el error aparece
  junto al campo.
- "Nombre de fantasía" y "Responsable" siguen siendo opcionales. Los días y horarios no cambian.
- Al editar una actividad cargada sin número de personas o sin vigencia, hay que completarlos para
  poder guardar.

## Decisiones

- La regla vive en `ActividadEspacioPWAWebForm`, que usan las dos pantallas. El modelo sigue
  admitiendo valores vacíos: no hay migración, los datos existentes no se modifican y la API de la
  PWA y el admin no cambian.
- Un POST del formulario web sin alguno de los cuatro campos ahora se rechaza. Reemplaza la
  compatibilidad con envíos anteriores que no mandaban categoría o número de personas.
- "Número de personas" sigue aceptando 0.
