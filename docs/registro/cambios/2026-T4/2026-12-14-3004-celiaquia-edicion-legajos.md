# Cambio: edición del legajo según rol y envío (#3004)

Provincia puede editar los datos de un legajo de su territorio antes de enviarlo. Después del envío, puede editarlo un técnico activo del expediente. Coordinación conserva la edición en todas las etapas, incluido Finalizado; el técnico no puede editar un expediente cerrado.

El detalle web y el endpoint que carga y guarda el formulario usan la misma regla de rol y estado. El endpoint mantiene el control territorial por legajo. No se modifican los permisos para reemplazar archivos, responder subsanaciones o hacer revisión técnica.

## Verificación

Una matriz de ocho casos comprobó la apertura del formulario, el resultado al guardar y el nombre finalmente persistido. Pasaron además las pruebas focalizadas del detalle canónico y de edición. El recorrido con teclado y navegador permanece pendiente.
