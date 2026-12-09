# Cambio: dos columnas en los datos del legajo de organización (#3028)

## Alcance

La ficha React de `/organizaciones/detalle/<pk>` conservaba un espacio para la foto que la plantilla Django ya no mostraba. Se quitó ese bloque de `organizacionLegajoPagina.tsx` para que ambos renderizadores usen la misma disposición.

## Comportamiento

«Datos de la Organización» muestra dos columnas de igual ancho en escritorio y apila los grupos en pantallas angostas. React reutiliza la grilla de `organizacion_detail.html`, que ya llega con la respuesta del legajo. No cambian los campos, el acceso a la edición ni la API.

## Verificación

- `npm test -- --project sisoc organizacionesLegajo.test.tsx`: la regresión detectó el bloque extra antes del cambio y las 10 pruebas pasaron después.
- `npm test -- --project sisoc --maxWorkers=3`: 2.022 pruebas aprobadas.
- En Orca, el legajo con datos sintéticos mostró dos columnas de 472,5 px a 1440 px y una columna a 390 px, sin desborde horizontal. Tab alcanzó el enlace de edición. La prueba no utilizó autenticación de Django ni datos del entorno del issue.
