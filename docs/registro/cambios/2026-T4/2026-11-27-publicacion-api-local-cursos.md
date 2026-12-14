# Cambio: Publicación de Cursos y API local de ejemplo

## Alcance

Desde la vista previa del borrador, un usuario con permisos de consulta y edición puede publicar la versión guardada. La publicación se envía por POST protegido con CSRF. La lista informa si el curso es borrador, está publicado o tiene cambios pendientes.

## Contrato

Los GET de catálogo y detalle entregan solo la versión publicada y responden sin sesión en desarrollo desde localhost. La [documentación para FCH](../../../integraciones/cursos_fch_api_local.md) incluye URLs y respuestas de ejemplo.

## Migración y reversión

Requiere revisión técnica por la migración de publicación y el acceso sin sesión delimitado al entorno local. La migración agrega al curso la fecha y el contenido publicado. Los cursos que existían quedan como borradores hasta publicar. Una reversión del código puede conservar los nuevos campos. Si se debe revertir también la migración, respaldar previamente el contenido publicado, que se perdería al quitar esos campos. Los borradores se conservan.


## Verificación

Pasaron 22 pruebas focalizadas de Cursos y del registro de rutas. La migración
se aplicó en MySQL local. Se comprobó el catálogo vacío por HTTP desde
localhost y el 404 de detalle. Con un curso temporal se verificó el catálogo y
el detalle después de publicar, y se revirtió el registro de prueba.
