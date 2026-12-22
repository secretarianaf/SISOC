# PDF de la Visita Inicial y del seguimiento desde cualquier dispositivo (#3052)

## Problema

El informe de pruebas de Alimentar Comunidad en HML (03/12/2026) reportó dos
fallas del PDF en Gestionar:

- INC-03: el PDF del Primer Seguimiento validado no se podía descargar con
  algunos usuarios. La app mostraba «El PDF está disponible para los
  seguimientos completados en este dispositivo».
- INC-02: el PDF de la Visita Inicial salía sin fotos, geolocalización ni
  firmas.

No era un tema de roles. La app arma el PDF con las respuestas que guardó el
dispositivo que envió el registro. En otro dispositivo, o con otro usuario, el
registro llega de SISOC sin respuestas: el seguimiento no tenía PDF y la Visita
Inicial se rearmaba con la precarga de SISOC, que no trae las firmas ni la
geolocalización de la visita.

## Decisión

SISOC ya guarda el documento que sube la app al enviar cada registro
(`PdfOficialGestionar`, #2630). Se agregó el `GET` de los dos endpoints para que
la app lo descargue, en lugar de exponer en SISOC las firmas y la geolocalización
de la visita y rearmar el PDF en cada dispositivo.

- `GET /api/relevamiento/pdf-oficial?sisoc_id=<relevamiento>` y
  `GET /api/relevamiento/seguimiento/pdf-oficial?sisoc_id=<instancia>` devuelven
  el PDF (`application/pdf`). Mismo alcance que el `POST` y el `PATCH`:
  provincias del territorial o asignación, más el alcance por programa.
- 404 si el registro está fuera del alcance o si SISOC no tiene el documento.
- Gestionar 1.1.77 usa estos `GET` cuando no tiene las respuestas en el
  dispositivo. Con respuestas, sigue armando el PDF como antes.

Trade-off aceptado: los registros enviados antes de Gestionar 1.1.62, o cuya
subida falló, no tienen documento en SISOC. La Visita Inicial se rearma con la
precarga, como antes, y ese PDF incompleto no se sube a SISOC. El seguimiento
explica que se descarga desde el dispositivo que lo envió.

## Archivos

- `src/backends/comedores/relevamientos/views/api_views.py`
- `src/backends/comedores/tests/test_pdf_oficial_gestionar_2630.py`
