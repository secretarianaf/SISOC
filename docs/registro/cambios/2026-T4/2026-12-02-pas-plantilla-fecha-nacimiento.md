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

## Verificación

Las pruebas cubren la importación CSV, la descarga y carga de la plantilla
Excel, los permisos, las fechas inválidas y las reglas visibles del formulario.
Pasaron 33 pruebas de backend con SQLite y la prueba de importación del
Buscador PAS en el frontend. La prueba de importaciones simultáneas requiere
MySQL. Django verificó que el modelo coincide con la migración de fecha de
nacimiento.
