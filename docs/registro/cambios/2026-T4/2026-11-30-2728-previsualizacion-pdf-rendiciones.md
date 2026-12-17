# Previsualización del documento compilado de rendiciones (#2728, punto 2)

## Qué cambia

En el detalle de una rendición, durante una Revisión Territorial o una Revisión
para Carga **en curso**, cuando todos los documentos vigentes quedaron marcados
como validados aparece el botón «Generar Previsualización de Documento». Genera
el mismo PDF consolidado de siempre, identificado como previsualización:

- en pantalla, con una aclaración fija bajo el botón;
- en el PDF, con una portada «PREVISUALIZACIÓN»;
- en el archivo descargado, con el prefijo `PREVISUALIZACION-`.

Al finalizar la etapa («Finalizar revisión territorial» o «Finalizar revisión
para Carga») el botón pasa a «Generar Descarga de Documento» y entrega la
versión final, sin portada. La previsualización deja de entregarse y su archivo
se borra cuando se genera la versión final.

Continúa `docs/registro/cambios/2026-T4/2026-11-11-2728-revisor-estados-rendiciones.md`
(punto 1 del issue).

## Decisiones

- La regla vive en `RendicionCuentaMensualService.modo_descarga_pdf`
  (`src/backends/comedores/rendicioncuentasmensual/services.py`), que devuelve
  previsualización, final o nada. Vista, API del detalle y generación la
  consultan; no se duplicó la condición.
- Durante la revisión, la validación de cada documento es una selección sin
  confirmar que se aplica recién al finalizar la etapa. La previsualización la
  cuenta como validada; no cambia la lógica de validación ni qué documentos
  entran al consolidado.
- Con la revisión en curso solo existe la previsualización, aunque todos los
  documentos ya estuvieran validados de antes (por ejemplo, tras una
  subsanación): la versión final se obtiene únicamente al finalizar la etapa.
- Se reutiliza la generación asíncrona de #2845
  (`src/backends/comedores/rendicioncuentasmensual/services_pdf_descarga.py`) y
  las mismas URLs. La huella de la previsualización es distinta de la final,
  así que la versión final nunca reutiliza un archivo de previsualización.
- La tarea de generación vuelve a calcular la huella antes de armar el PDF: si
  la rendición cambió de versión o de documentos desde la solicitud (por
  ejemplo, se finalizó la etapa), no guarda el archivo y pide generarlo de
  nuevo. Así el archivo guardado siempre corresponde a su huella.
- Las solicitudes de documentos faltantes no bloquean la previsualización: el
  issue la condiciona solo a que todos los documentos estén validados.
- Se aplicó igual en la pantalla Django y en la pantalla React del detalle
  (capacidad `pdf_es_previsualizacion` de la API del detalle).

## Despliegue

Sin migraciones, permisos ni settings nuevos.
