# PDF del seguimiento desde cualquier dispositivo (#3052, INC-03)

## Problema

El informe de pruebas de Alimentar Comunidad en HML (03/12/2026) reportó que el
PDF del Primer Seguimiento validado no se podía descargar en Gestionar con
algunos usuarios. La app mostraba «El PDF está disponible para los seguimientos
completados en este dispositivo».

No era un tema de roles: la app arma el PDF con las respuestas que guardó el
dispositivo que envió la instancia. En otro dispositivo, o con otro usuario,
la instancia llega de SISOC sin respuestas.

## Decisión

SISOC ya guarda el documento que sube la app al enviar cada instancia
(`PdfOficialGestionar`, #2630). Se agregó el `GET` del mismo endpoint para que
la app lo descargue, en lugar de exponer las respuestas de la instancia y
rearmar el PDF en cada dispositivo.

- `GET /api/relevamiento/seguimiento/pdf-oficial?sisoc_id=<instancia>` devuelve
  el PDF (`application/pdf`). Mismo alcance que el `POST` y el `PATCH`:
  provincias del territorial o asignación, más el alcance por programa.
- 404 si la instancia está fuera del alcance o si SISOC no tiene el documento.
- Gestionar 1.1.77 usa este `GET` cuando no tiene las respuestas en el
  dispositivo. Con respuestas, sigue armando el PDF como antes.

Trade-off aceptado: las instancias enviadas antes de Gestionar 1.1.62, o cuya
subida falló, no tienen documento en SISOC. La app explica que se descarga desde
el dispositivo que la envió, y después queda disponible en todos.

## Archivos

- `src/backends/comedores/relevamientos/views/api_views.py`
- `src/backends/comedores/tests/test_pdf_oficial_gestionar_2630.py`
