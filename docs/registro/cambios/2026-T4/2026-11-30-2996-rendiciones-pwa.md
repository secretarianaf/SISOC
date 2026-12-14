# Cambio de rendiciones de Espacios Comunitarios (#2996)

## Alcance

El Formulario V de Línea Secos apunta a la planilla solicitada en el issue, que ya existía en el repositorio. La selección se define en `src/backends/comedores/rendicioncuentasmensual/models.py`. Línea Tradicional conserva su planilla.

## Comportamiento

En la PWA, un rechazo por tamaño de un adjunto deja disponible la rendición para corregirla. Se detienen los reintentos de ese archivo y se quita el envío pendiente de la cola local. La persona puede eliminar el adjunto, cargar el reemplazo y volver a enviar la rendición.

## Verificación

- SISOC: 42 pruebas del módulo aprobadas. Se verificó el contenido de la descarga de Línea Secos y de Línea Tradicional.
- PWA: 118 pruebas aprobadas y build de producción exitoso.
- Chromium en tamaño móvil, con datos de prueba y un servidor simulado: rechazo HTTP 413, eliminación del archivo, carga del reemplazo y presentación confirmada.
- La persona que pidió el cambio confirmó la prueba en la vista local.
