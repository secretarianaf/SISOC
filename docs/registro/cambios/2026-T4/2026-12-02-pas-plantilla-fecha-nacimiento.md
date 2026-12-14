# Fecha de nacimiento y plantilla para importar titulares PAS

## Alcance

La pantalla `/v2/pas/buscador/importar` muestra la fecha de nacimiento entre
las columnas opcionales y permite descargar la plantilla Excel. PAS usa
los mismos encabezados para la plantilla y la pantalla, y aplica a la descarga
el permiso de importación existente.

## Comportamiento

Se pueden importar archivos CSV y XLSX. La fecha de nacimiento es opcional
y admite `dd-mm-aaaa` y `dd/mm/aaaa`. El valor se guarda como fecha en el padrón.
Se puede dejar la celda vacía u omitir la columna.

En XLSX, los errores indican la fila física de la hoja activa, incluso
después de filas vacías. DNI y CUIT se pueden cargar como texto o como
números enteros positivos exactos; no se importan números negativos, con
fracciones o fuera del rango admitido. Para conservar ceros a la izquierda
o evitar que Excel redondee el identificador, se debe usar texto desde el
origen. El CSV conserva su interpretación de documentos y su numeración.

El XLSX se lee y valida antes de tomar el bloqueo del catálogo PAS. Se
admiten hasta 250.000 filas de datos más el encabezado, 64 columnas, 25 MiB
de archivo, 300 MiB descomprimidos y 64 Mi caracteres en los campos que se
importan. Si se supera un límite, no se escribe en el padrón; se debe
dividir o ajustar el archivo y volver a cargarlo. La detección de duplicados,
la asignación de identificadores y la escritura siguen siendo transaccionales.

## Verificación

Las pruebas cubren la importación CSV, la descarga y carga de la plantilla
Excel, los permisos, las fechas inválidas y las reglas visibles del formulario.
Pasaron 33 pruebas de backend con SQLite y la prueba de importación del
Buscador PAS en el frontend. La prueba de importaciones simultáneas requiere
MySQL. Django verificó que el modelo coincide con la migración de fecha de
nacimiento.

La revisión de XLSX verificó en Docker/SQLite los números de fila, los
identificadores numéricos ambiguos, los límites antes del bloqueo y la
compatibilidad del CSV. La concurrencia real no se ejecutó en SQLite.
