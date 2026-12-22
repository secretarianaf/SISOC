# Cambio: selector de admisiones del legajo de comedores (#3116)

## Alcance

«Seleccionar Convenio» vuelve a abrir el legajo con la admisión elegida. El enlace se generaba a partir de la ruta de la petición JSON y enviaba al usuario a la API en vez de al legajo.

## Comportamiento

La API de ficha genera el enlace con la ruta nombrada `comedor_detalle` y conserva el uso de `replace_query` para sustituir `admision_id` sin perder los demás parámetros. Se reutiliza la ruta que ya usa el bloque de intervenciones del legajo. No cambian la lógica de selección, los permisos, el esquema de la API ni los datos.

## Verificación

- `pytest src/backends/comedores/comedores/tests/test_web_comedor_ficha.py`: la regresión falló antes del arreglo por la ruta de la API; luego pasaron las 22 pruebas del archivo.
- `pytest src/backends/comedores/comedores/tests`: 368 pruebas aprobadas con SQLite aislado.
- En Orca, con un comedor sintético y dos admisiones, se comprobó por teclado en escritorio que el selector conserva el legajo y muestra la fecha de la admisión elegida. No se confirmó el recorrido móvil completo.
- No se ejecutaron CI ni despliegue.
