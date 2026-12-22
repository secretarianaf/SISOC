# Cambio: edición del legajo según rol y envío (#3004)

Provincia puede editar los datos de un legajo de su territorio antes de enviarlo. Después del envío, puede editarlo un técnico activo del expediente. Coordinación conserva la edición en todas las etapas, incluido Finalizado; el técnico no puede editar un expediente cerrado.

El detalle web y el endpoint que carga y guarda el formulario usan la misma regla de rol y estado. El endpoint mantiene el control territorial por legajo. No se modifican los permisos para reemplazar archivos, responder subsanaciones o hacer revisión técnica.

El detalle v2 expone `puede_editar_datos`, calculado por el servidor, y ofrece `GET`/`PUT /api/celiaquia/legajos/{id}/datos/` para el formulario completo. El `PUT` conserva la validación, el alcance territorial de destino y el bloqueo transaccional del expediente; no escribe adjuntos ni otros datos del circuito. El editor nativo y v2 delegan en el mismo servicio de validación y persistencia. Los selectores v2 reutilizan los catálogos de sexo/nacionalidad y las consultas de municipio/localidad limitadas al expediente. Un legajo histórico con campos faltantes se puede leer y completar; el `PUT` exige todos los campos obligatorios y recibe también los opcionales para no limpiarlos por omisión.

## Verificación

Una matriz de ocho casos comprobó la apertura del formulario, el resultado al guardar y el nombre finalmente persistido. Pasaron además las pruebas focalizadas del detalle canónico y de edición. El recorrido con teclado y navegador permanece pendiente.

La cobertura v2 añade permisos y persistencia por rol, rechazo de técnicos no asignados, denegación de destinos fuera del alcance subprovincial en REST y en el editor nativo, y lectura de legajos incompletos. La suite backend focalizada pasó 45 pruebas; los dos tests del formulario React v2 pasaron. El recorrido real de navegador queda para la verificación integrada del PR.
