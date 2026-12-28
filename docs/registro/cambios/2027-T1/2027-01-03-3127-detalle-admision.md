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
