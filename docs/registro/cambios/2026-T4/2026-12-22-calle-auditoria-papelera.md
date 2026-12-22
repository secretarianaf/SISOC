# Cambio: Auditoría y Papelera de Situación de Calle

## Alcance

El personal autorizado puede consultar en Auditoría las operaciones de Dispositivos,
Relevamientos y Casos DataCalle. La Papelera sigue reservada a superusuarios.
El cambio se limita a SISOC: no requiere otra versión de la aplicación móvil.

## Comportamiento

- **Papelera (#3113).** Se reprodujo un error al combinar filas remotas: el core
  intentaba convertir un UUID con guiones a entero. Las rutas de restauración y
  los validadores React también exigían enteros. Se admiten ambos formatos,
  incluido el recorrido core → backend de Dispositivos. Volver lleva al listado
  con sus filtros, no a la respuesta JSON.
- **Dispositivos.** Se usa el mismo borrado lógico que en DataCalle. El formulario
  y el administrador mantienen la protección de vínculos y registran quién
  eliminó. Se conservan el archivo y la fila.
- **Relevamientos y casos.** Al restaurar el operativo sólo vuelven los casos
  con la misma fecha y hora de baja de esa cascada. Un caso con operativo
  eliminado requiere recuperar primero el operativo. El reenvío móvil de un
  caso borrado sigue reactivándolo. La vista previa no incluye el cuestionario.
- **Auditoría.** Las altas y modificaciones siguen en el registro existente.
  Las señales de baja y restauración agregan un cambio de campo «Papelera» en
  el objeto afectado; el restablecimiento es una actualización. El equipo y las
  localidades dejan constancia del cambio sin copiar integrantes ni ubicaciones.
  El servidor identifica al actor autenticado por token. Los formularios de
  usuarios registran cambios efectivos de rol y provincia DataCalle bajo Usuario;
  no se restauran permisos desde Papelera.

## Despliegue y límites

Aplicar la migración `dispositivos.0009_dispositivo_soft_delete` antes de iniciar
el código nuevo. Agrega campos anulables de fecha y usuario y un índice de fecha.
Actualizar el core, el backend de Dispositivos y el build de SISOC en conjunto.
No se reconstruyen eventos anteriores ni registros borrados físicamente.
Una reversión al código anterior volvería a mostrar dispositivos dados de baja:
comprobarlos antes de revertir y no retirar las columnas con bajas registradas.

Para una consulta de solo lectura sobre una base autorizada, filtrar por
`deleted_at IS NOT NULL` y consultar `id`, `deleted_at` y `deleted_by_id` en
`datacalle_relevamiento`, `datacalle_encuesta` o, tras migrar, `dispositivos_dispositivo`.
En Auditoría el UUID está en `auditlog_logentry.object_pk`, no en `object_id`.
No restaurar filas por SQL: se omitirían las validaciones, la cascada y el evento.

## Verificación

- Regresión distribuida: `pytest src/backends/kernel/tests/test_papelera_backends.py -k datacalle_uuid`.
  Se simuló sólo el transporte entre servicios con las URL reales y SQLite.
- Migración aplicada en SQLite aislado y comprobación de modelos sin cambios pendientes.
- React: `npm run typecheck`, `npm run lint`, `npm test -- --maxWorkers=2`
  y build Vite de SISOC. En Orca se abrió el listado y la vista previa con
  respuestas sintéticas de Django. El POST se probó en Django, no en producción.
- No se consultaron registros ni trazas de producción. El error reproducido
  explica el síntoma, pero no acredita la causa de cada incidente en producción.
- Prueba adicional con dos procesos, `config.settings` sin DataCalle y
  `dispositivos_runtime.settings`, en un contenedor sin red externa: listado,
  vista previa y POST con sesión y CSRF reales por HTTP local; consulta del
  historial desde el core. Los tres pedidos internos devolvieron 200.
- La suite general de backend se inició antes del último ajuste: 13 490 pasaron,
  52 omitidas, 6 fallas. De esas seis, cinco pasaron al repetir con la ruta de
  ejemplo corregida, hosts locales y sin dependencias npm en el análisis de CSV.
  La inscripción libre de VAT devuelve 400 en vez de 201 también en la base
  limpia `cde2e40bd`. No se ejecutó MySQL ni la CI remota.
