# Secciones plegables y selector de estado a la derecha en el detalle de la rendición (#2728)

## Qué cambia

Es solo un cambio visual del detalle de la rendición mensual, en la pantalla
Django y en la React:

- Cada bloque (Datos de la rendición, Acciones del proceso, Auditoría y
  Documentación asociada) es una sección plegable con ícono, título y
  subtítulo, con el mismo formato que la carga de actividades del espacio
  (`comedor/actividad_espacio_pwa_form.html`).
- En «Acciones del proceso», las acciones de la etapa quedan a la izquierda y
  el selector «Modificar estado de la rendición» con su botón pasa al margen
  derecho. En pantallas angostas los dos bloques se apilan.

Continúa `docs/registro/cambios/2026-T4/2026-12-14-2728-selector-estado-rendicion-react.md`.

## Decisiones

- Sin cambios funcionales: los formularios, sus campos, los POST, los permisos
  y las condiciones que muestran cada bloque siguen iguales. Plegar una sección
  solo la oculta; no descarta lo que se esté editando.
- Se reutiliza `comedorFormModerno.css`, como la carga de actividades y los
  detalles de CDI. Esa hoja también da su estilo oscuro a los campos y las
  etiquetas de la página.
- En React se hizo como la sección de `cdiTrabajadoresForm.tsx`.

## Despliegue

Sin migraciones, permisos ni settings nuevos.
