# Cambio: Rediseño del constructor de Cursos

## Alcance

Se actualizaron el selector de programa, el listado, el editor y la vista previa en `src/backends/sisoc_core/cursos/templates/cursos/`. La hoja de estilos y el JavaScript del editor viven en `src/backends/sisoc_core/cursos/static/cursos/`. El [plan de rediseño](../../../plans/2026-T4/2026-11-27-redisenio-cursos.md) registra el análisis de plataformas y el procedimiento para volver a la interfaz anterior.

## Comportamiento

La sección de Cursos usa la tipografía y los colores temáticos de SISOC. El editor incorpora un índice para ir a Datos del curso, Materiales y Evaluación. Las filas de materiales y preguntas se pueden plegar y muestran el título o enunciado. Las filas nuevas y las que requieren corrección se abren automáticamente. El guardado queda identificado como acción principal, y los cursos guardados tienen acceso directo a su vista previa.

El listado distingue el estado vacío de los borradores existentes. La vista previa muestra el valor de PAS y organiza el contenido para leer presentación, recorrido, recursos y evaluación. El rediseño es compatible con los borradores existentes y no requiere migraciones.

## Verificación

Pasaron las 13 pruebas de Cursos, el chequeo de formato de los siete templates y la comprobación de sintaxis del JavaScript. En Chrome se revisó el editor en escritorio y con una ventana emulada de 400 px. También se verificaron el salto a Materiales, la creación de una fila y la actualización del título plegable al escribir. La prueba visual se hizo sin guardar contenido. La aceptación del usuario queda pendiente.
