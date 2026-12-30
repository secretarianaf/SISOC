# Cambio: Coordinación puede cargar el Excel de cruce (#3004)

## Comportamiento

Coordinación puede cargar el Excel de cruce sin ser parte del equipo asignado. Se conserva la regla de asignación activa para los técnicos y no se habilita la carga para Provincia. Los estados permitidos se siguen comprobando en el servicio de cruce; un expediente finalizado requiere una reapertura antes de reprocesar.

## Verificación

Los casos por API y por la ruta Django reproducían el rechazo a Coordinación y ahora llegan al servicio con el expediente correcto. Vitest comprueba las opciones por rol y estado. Falta la comprobación de la carga real en navegador.

La verificación independiente utilizó un XLSX sintético real en las dos rutas:
Coordinación sin asignación y el técnico activo completaron el cruce, y las
solicitudes denegadas mantuvieron el estado persistido. El conjunto de
regresiones no duplicadas pasó 24 casos.
