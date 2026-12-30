# Cambio: QR y URL acortada de la Encuesta de satisfacción de CDI (RF-02, RF-03)

## Alcance
Quinta parte de la encuesta pública de satisfacción de familias de CDI: el QR y la URL acortada que se difunden en los centros. La especificación pide un único QR y una única URL de alcance nacional, que se distinguen solo por el canal (`canal=qr` o `canal=url`, sección 3), y que Administrador SIMEPI los obtenga desde SISOC en PNG y SVG aptos para imprimir (RF-03).

- `src/backends/cdi/centrodeinfancia/services_encuesta_satisfaccion_qr.py`: direcciones, generación del QR y quién lo obtiene.
- `src/backends/cdi/centrodeinfancia/views_encuesta_satisfaccion.py`: `EncuestaCortaView`, la URL acortada.
- `src/backends/cdi/centrodeinfancia/views_reportes.py`: `ReporteEncuestaQRView` en `/centrodeinfancia/reportes/encuesta-satisfaccion/qr/`.
- Pantalla de Reportes: `src/backends/cdi/centrodeinfancia/templates/centrodeinfancia/reportes.html` y `src/frontends/apps/sisoc/src/routes/cdiReportes.tsx`.
- `src/backends/config/backends.json`: prefijo `encuesta-cdi/` del backend de CDI.
- `requirements/base.txt`: `segno==1.6.6`.

## Comportamiento
- **URL acortada:** `/encuesta-cdi/`, pública, redirige a `/centrodeinfancia/encuesta-satisfaccion/?canal=url`. Es una ruta de SISOC y no un acortador externo, que podría rastrear a las familias.
- **QR:** codifica `/centrodeinfancia/encuesta-satisfaccion/?canal=qr` con el dominio del pedido, así el QR generado en cada ambiente apunta a ese mismo ambiente. Se descarga en PNG (escala 16, borde de 4 módulos) o SVG, con corrección de errores media.
- **Quién:** solo Administrador SIMEPI y el superusuario ven la tarjeta «QR y enlace de la encuesta» en Reportes y descargan el QR; el resto de los perfiles con acceso a Reportes recibe 403 en la descarga y la API web devuelve `encuesta_qr: null`.

## Decisiones
- **Dependencia nueva `segno`.** El repo no tenía cómo generar un QR. `segno` es Python puro, sin dependencias propias, y genera PNG y SVG. La alternativa, generar el QR una vez fuera de SISOC y entregarlo, no cumplía «obtener desde SISOC» y obligaba a regenerarlo a mano si cambia el dominio. Decisión tomada con quien pidió el cambio.
- **Prefijo `encuesta-cdi/`.** La URL acortada tiene que ser corta y no puede vivir bajo `centrodeinfancia/`; el core la reenvía al backend de CDI como cualquier otro prefijo.

## Verificación
- `pytest src/backends/cdi/centrodeinfancia/tests/test_encuesta_satisfaccion_qr.py`: redirección de la URL acortada, QR PNG idéntico al que codifica la dirección con canal QR, SVG con título, 403 para Equipo Nacional, Auditoría, EGP y Analista de datos, y la tarjeta en la pantalla y la API web.
- `test_web_reportes.py` actualizado; `vitest` de `cdiReportes.test.tsx`: 12 pasan.
- `black`, `pylint`, `djlint`, `tsc` y `eslint`: sin observaciones.
- Pendiente para el deploy: la imagen del backend tiene que reconstruirse para instalar `segno`.
