# Cambio: documentos de Dispositivos por ruta autorizada (#3068)

## Alcance
El issue #3068 reporta que las imágenes de "Observaciones y documentación" del legajo de Dispositivos (Situación de Calle) respondían 403 en HML. Se pidió el arreglo de fondo: entregar los documentos por una vista autorizada en lugar de `/media/`.

Código principal:
- `src/backends/dispositivos/dispositivos/services.py`: `url_documentacion` y `abrir_documentacion`.
- `src/backends/dispositivos/dispositivos/views.py`: `DispositivoDocumentacionView` y los enlaces del detalle (`build_detalle_secciones`).
- `src/backends/dispositivos/dispositivos/urls.py`: ruta `dispositivos_documentacion`.
- `src/backends/dispositivos/dispositivos/forms.py`: `DocumentacionInput` y `documentacion_guardada`.
- `src/backends/dispositivos/dispositivos/web_api_dispositivo_form.py` y `templates/dispositivos_form.html`: enlaces del formulario.
- `docs/operacion/nginx/sisoc-{qa,homologacion,produccion}.conf`: `location ^~ /media/dispositivos/ { return 404; }`.

Se hizo como `AdjuntoDescargarView` (`src/backends/comedores/relevamientos/views/adjuntos_views.py`) y la descarga de documentación de intervenciones CDI.

## Comportamiento
- Ruta nueva `GET /dispositivos/<pk>/documentacion/<campo>/`. Exige sesión y `dispositivos.view_dispositivo` o `dispositivos.change_dispositivo` (los permisos del detalle y de la edición). Aplica el alcance territorial: fuera de él, 404. Solo acepta los cinco campos de documentación; otro campo, un espacio vacío o un archivo ausente del storage dan 404.
- PDF, JPG y PNG se muestran en el navegador (`inline`) con su tipo; cualquier otra extensión se descarga como `application/octet-stream`. Siempre `X-Content-Type-Options: nosniff` y `Cache-Control: private, no-store`.
- El detalle nativo, la API web del legajo, el formulario nativo y la API del formulario (`saved.url`) enlazan la ruta nueva. La forma del JSON no cambia, así que el front v2 no requiere cambios.
- El formulario toma los documentos guardados antes de procesar el envío: una subida rechazada ya no aparece como "guardada" con un enlace a un archivo que no existe.

## Causa del 403 (hipótesis, no confirmada en el servidor)
En HML los procesos corren como UID 10001. Las ACL por defecto que aplica `src/scripts/operacion/provision_hml_runtime_permissions.py` no dan acceso a otros usuarios en directorios nuevos de media. `media/dispositivos/documentacion/` es nuevo, así que nginx no puede recorrerlo. La vista nueva lee el archivo con la identidad de la aplicación, que sí tiene acceso. Producción no usa ese overlay.

## Despliegue y límites
- Los deploys no aplican Nginx (`docs/operacion/nginx/README.md`). Infra debe activar el bloqueo de `/media/dispositivos/` en cada servidor. Hasta entonces la URL directa sigue siendo pública, aunque la aplicación ya no la enlaza.
- El admin de Django (solo superusuarios) sigue mostrando el enlace estándar a `/media/`; con el bloqueo activo ese enlace da 404.
- En desarrollo (`DEBUG`), `/media/` sigue sirviéndose localmente.

## Verificación
- RED: 19 tests fallaron antes de implementar (ruta inexistente y contrato Nginx).
- GREEN: `pytest src/backends/dispositivos` + contratos Nginx: 491 passed, 1 skipped (contenedor local con SQLite).
- `SISOC_NGINX_DOCKER_TESTS=1 python -m unittest src/backends/kernel/tests/test_nginx_docker_contract.py`: OK (QA, HML y PRD devuelven 404 para `/media/dispositivos/`).
- Black, Pylint (10.00) y djLint sobre los archivos tocados: sin errores.
- No verificado: prueba en navegador contra HML, aceptación humana ni la activación de Nginx en los servidores.
