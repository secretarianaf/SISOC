# Cambio: previsualizar y procesar el alta de Celiaquía (#3004)

## Alcance

El alta por Excel de Provincia en Django y v2 muestra la vista previa antes de habilitar Guardar. El circuito reutiliza la importación y el procesamiento de expedientes existentes.

## Comportamiento

- La vista previa no crea el expediente. Al cambiar de Excel, se invalida la vista previa de la selección anterior.
- La confirmación valida que el archivo y el usuario coincidan con la vista previa. La creación y el procesamiento comparten una transacción; un error no deja un expediente nuevo pendiente en `CREADO`.
- Los expedientes que ya estaban en `CREADO` conservan su estado y su acción de procesamiento. No se migran datos. Los clientes existentes del alta REST mantienen su contrato; la UI v2 usa la acción adicional `alta-excel`.

## Verificación

- Docker/SQLite: 27 pruebas de vista previa, alta y proyección canónica.
- Vitest: 22 pruebas de alta en las dos pantallas React.
- Falta la prueba de integración sobre la rama final y un recorrido en Orca; no se verificó homologación.
