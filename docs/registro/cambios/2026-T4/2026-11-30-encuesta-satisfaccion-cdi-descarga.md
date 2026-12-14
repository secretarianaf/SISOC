# Cambio: descarga de la Encuesta de satisfacción de CDI en Reportes (210SatisfaccionCDI)

## Alcance
Cuarta parte de la encuesta pública de satisfacción de familias de CDI: la descarga de las respuestas desde Legajos → Centros de Infancia → Reportes (sección 10 de la especificación, RF-21 a RF-23).

- `src/backends/cdi/centrodeinfancia/services_encuesta_satisfaccion_descarga.py`: filtros, alcance, columnas, CSV, XLSX, nombre del archivo y registro de la descarga.
- `src/backends/cdi/centrodeinfancia/views_reportes.py`: vista `ReporteEncuestaSatisfaccionDescargaView` en `/centrodeinfancia/reportes/encuesta-satisfaccion/descargar/` y opciones de filtro en la pantalla de Reportes.
- `src/backends/cdi/centrodeinfancia/models_encuesta_satisfaccion.py` y `src/backends/cdi/centrodeinfancia/migrations/0060_encuesta_satisfaccion_descarga.py`: modelo `EncuestaSatisfaccionDescarga`.
- Pantalla: `src/backends/cdi/centrodeinfancia/templates/centrodeinfancia/reportes.html` y su par React `src/frontends/apps/sisoc/src/routes/cdiReportes.tsx`, con los datos de `src/backends/cdi/centrodeinfancia/web_api.py`.

## Comportamiento
- **Quién descarga:** el mismo permiso que el resto de Reportes, `auth.role_reportes_cdi`, que tienen los cinco grupos SIMEPI (Administrador, Analista de datos, Equipo Nacional, Auditoría y EGP) y el superusuario. Referente y Trabajador de CDI reciben 403 aunque escriban la URL (RF-22).
- **Alcance:** el de Reportes (`aplicar_scope_centros_cdi`): los perfiles nacionales, todo el país; EGP, solo su jurisdicción, aunque pida otra provincia en el filtro.
- **Filtros:** fecha de carga desde y hasta, jurisdicción, departamento, centro, sala y canal. Departamento y centro aparecen cuando se eligió la provincia del reporte, con la misma recarga de la pantalla que ya usa el resumen. Los valores inválidos se ignoran.
- **Columnas:** las de la vista `v_210SatisfaccionCDI_descarga`, código y etiqueta de cada variable, sin token, `ip_hash`, captcha ni hash de integridad, con `fecha_carga` en hora Argentina. Incluye las respuestas de CDI dados de baja.
- **CSV:** UTF-8 con BOM, separado por punto y coma; sale de a partes y cubre las 200.000 filas que pide la especificación (unos 1,5 s de armado medido para 200.000 filas sintéticas).
- **XLSX:** hojas `210SatisfaccionCDI`, `Metadatos` (fecha, usuario, perfil, alcance, filtros, versión y cantidad de filas) y `Diccionario`. Se sirve hasta 30.000 filas (`ENCUESTA_CDI_XLSX_MAX_FILAS`); con más, vuelve a Reportes con un aviso que pide el CSV o acotar con filtros.
- **Nombre:** `210SatisfaccionCDI_<alcance>_<AAAAMMDD_hhmm>.xlsx|csv`, en hora Argentina; el alcance es `nacional` o la jurisdicción del EGP.
- **Registro:** cada descarga guarda usuario, perfil, alcance, filtros, formato, cantidad de filas y versión del instrumento (RF-23, CP-18).

## Decisión
- **Límite del XLSX.** El XLSX se arma entero antes de mandarse (medido: 9,9 s para 20.000 filas, unos 100 s para 200.000) y el proxy del core corta a los 25 s sin datos (`READ_TIMEOUT_SECONDS` en `src/backends/kernel/core/backend_proxy.py`), además del timeout de 75 s de Gunicorn. El requisito de 200.000 filas lo cumple el CSV. La alternativa, generar el XLSX en segundo plano, requería un worker que el backend de CDI no tiene. Propuesta del agente.

## Verificación
- `pytest src/backends/cdi/centrodeinfancia/tests/test_encuesta_satisfaccion_descarga.py`: 15 pasan (perfiles nacionales, EGP, Referente y Trabajador con 403, filtros, XLSX con sus tres hojas, CSV, registro, límite del XLSX, pantalla y API web).
- `test_web_reportes.py` y `test_reportes.py` actualizados y en verde (76 con la descarga).
- Suite del vertical CDI y tests del kernel de backends y activación React: sin fallas nuevas; fallan los dos N+1 del admin de CDI que fallan igual en local sobre `development`.
- `vitest` de `cdiReportes.test.tsx`: 10 pasan. `tsc`, `eslint`, `black`, `pylint` y `djlint`: sin observaciones.

La columna de comentarios se conserva por compatibilidad de esquema y exportación. En respuestas nuevas queda vacía porque el formulario y la API no reciben texto libre. Se mantienen la neutralización de fórmulas y el alcance de las descargas.
