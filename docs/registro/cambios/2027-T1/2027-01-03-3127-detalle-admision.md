# Cambio: abrir el detalle de admisión con expedientes de pago (#3127)

## Alcance

Desde «Datos de admisión» en la ficha de un comedor, «Ver detalles» mostraba un
error si había un expediente de pago. La API de detalle leía `ExpedientePago.monto`,
un atributo inexistente, y devolvía HTTP 500.

## Comportamiento

La API usa `ExpedientePago.total`, el mismo campo que el listado de expedientes.
La respuesta mantiene la clave de texto `monto`: conserva los decimales y el cero,
y muestra `-` si no se registró un total. No cambian las rutas, los permisos ni los
datos guardados.

## Verificación

Con Django y SQLite aislados, los tres casos de regresión reprodujeron el error
antes de la corrección. Después, la API devolvió HTTP 200 y el importe esperado
en los tres casos: total decimal, cero y total ausente.

```bash
pytest -q src/backends/comedores/admisiones/tests/test_web_api_detalle_ad03.py
```

La suite de admisiones y las pruebas de ficha de comedor y expedientes de pago
dieron 393 pruebas aprobadas y 2 omitidas. En Orca, el vínculo «Ver detalles»
abrió la admisión y mostró el monto sintético en escritorio (con Enter) y móvil.
No se consultaron datos ni se verificó el despliegue de producción.

## Corrección de la verificación «Front v2»

En el PR #3131, `npm audit --omit=dev --audit-level=low` fallaba al detectar
[GHSA-6746-99mh-37fc](https://github.com/advisories/GHSA-6746-99mh-37fc) y
[GHSA-26pv-57r2-4g6r](https://github.com/advisories/GHSA-26pv-57r2-4g6r) en Axios 1.20.0.
Se fijó Axios 1.23.0 en `@sisoc/api` y `@sisoc/celiaquia`, la misma versión
que usa `development` en el commit `70217ab48`. El lockfile mantiene una sola
instalación compartida y no actualiza las dependencias ajenas a Axios.

Con Node 22.14.0, `npm ci` pasó y la auditoría de dependencias de producción
pasó de un hallazgo de severidad alta a cero hallazgos. No se cambió el workflow
de CI ni se omitió la auditoría.

## Corrección de la verificación «Tests automatizados»

El primer intento del job `pytest` se detuvo al descargar el archivo de idioma
de Tesseract, antes de ejecutar pruebas. La misma descarga funcionó en un
contenedor aislado y se solicitó un reintento puntual, sin modificar el
Dockerfile.

En la rama del hotfix se reprodujo además un fallo de
`test_api_vat_web_inscripcion_libre_prioriza_documento_principal_sobre_cuil`:
la comisión de prueba tenía una fecha de fin fija y ya vencida, por lo que el
POST devolvía HTTP 400 en vez de 201. Se trasladó el ajuste `155c8ad18` de
`development`, que construye una comisión vigente con fechas relativas al día
de ejecución. Se conservan las aserciones y la regla de vencimiento de la API.
En Docker con SQLite, la prueba focalizada pasó y el archivo de pruebas de VAT
dio 346 aprobadas y 3 omitidas.
