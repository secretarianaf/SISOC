# Cambio: correcciones sobre las personas con identidad reservada

## Alcance

Nómina, ficha y cupo alimentario de los comedores, en Django y React. Corrige errores de los PR #2923
y #2993 y el botón que confirma una derivación en la nómina Django.

## Comportamiento

- **Asistentes en la nómina:** suma a las personas con identidad reservada en las pestañas Alimentaria
  y Todas, como ya hacía la ficha. En Actividades no las suma, porque no están registradas como
  inscriptas en ninguna actividad.
- **Cupo alimentario:** el descuento se aplica solo en Línea Secos y Línea Tradicional. Antes, un valor
  guardado también reducía el cupo de los demás programas PNUD, donde el dato no se ve.
- **Cambio de programa:** la cantidad vuelve a 0 cuando el comedor entra o sale de esas dos líneas.
  Entre Secos y Tradicional se conserva. Queda en la auditoría.
- **Aviso de cupo:** pasa de "2 de 2 personas conveniadas" a "2 de 2 lugares ocupados (5 personas
  conveniadas, 3 con identidad reservada)". Sin identidad reservada, solo se informan los lugares.
- **Admin:** dejar vacía la cantidad guarda 0; antes daba error 500.
- **Ficha React:** sin Datos del Convenio cargados muestra 0 en lugar de un valor vacío.
- **Derivación:** "Confirmar derivación" vuelve a responder en la nómina Django de comedores.

## Implementación

- No hay migración. Los valores que ya quedaron guardados en otros programas dejan de descontar y
  vuelven a 0 en el próximo cambio de programa.
- El texto del cupo se arma en `resumen_cupo_nomina_alimentaria`
  (`src/backends/comedores/pwa/services/nomina_service.py`) y lo usan las dos pantallas.
- El valor se descarta en `src/backends/comedores/comedores/signals.py`, así vale para cualquier
  pantalla o proceso que guarde el comedor con `save()`.
- `base.html` dibuja los modales después de `customJS`: `nomina_derivar.js` se carga con `defer`.
