# Plan de rediseño del constructor de Cursos

## Cambios previstos

- Dar al selector y al listado una cabecera clara, una acción principal y un estado vacío con orientación.
- Organizar el editor en Datos del curso, Materiales y Evaluación, con un índice lateral en escritorio y navegación en línea en pantallas angostas. Usar controles, tipografía, paleta y temas existentes de SISOC.
- Plegar materiales y preguntas guardados. Abrir automáticamente filas nuevas o inválidas, dejar las acciones de alta junto a sus secciones y distinguir Guardar borrador de Ver vista previa guardada.
- Dar a la vista previa una lectura editorial del recorrido, los recursos y la evaluación. Los nombres de campos, validaciones, permisos, rutas y datos continúan utilizando el constructor existente.
- Verificar apertura y guardado, filas dinámicas, errores de validación, diseño responsive y permisos con las pruebas pertinentes de Cursos.

## Rollback

El cambio está limitado a los templates de Cursos, su JavaScript y una hoja CSS nueva. La base de datos conserva el mismo esquema. Los borradores guardados durante el rediseño se pueden leer con ambas interfaces.

Para esta copia de trabajo se guardó una copia previa en `var/cursos-ux-antes/`. Desde la raíz del repositorio, el modo de reversión es:

1. Revisar el diff de los archivos de Cursos y preservar cualquier edición posterior al rediseño.
2. Restaurar los siete templates homónimos desde `var/cursos-ux-antes/templates/` a `src/backends/sisoc_core/cursos/templates/cursos/` y `editor.js` desde la copia a `src/backends/sisoc_core/cursos/static/cursos/editor.js`. Retirar la hoja `cursos.css` nueva una vez que los templates restaurados dejaron de referenciarla.
3. Recargar el navegador y abrir Cursos → PAS → Editar y Previsualizar sobre un borrador existente. La migración de Cursos queda aplicada.
4. Si el rediseño se registra en un commit propio, usar `git revert <commit-del-rediseño>` en la rama correspondiente como alternativa a los pasos de copia local.
