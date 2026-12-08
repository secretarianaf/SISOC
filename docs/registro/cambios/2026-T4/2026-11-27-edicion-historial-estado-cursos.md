# Cambio: Edición, historial y estado de Cursos

## Comportamiento

Al editar un curso, el formulario muestra los materiales y las preguntas que ya existen. Los botones Agregar material y Agregar pregunta agregan una fila bajo demanda. Los errores mantienen visible la fila afectada.

La vista previa de un curso publicado se identifica como Vista previa del curso y ofrece Editar curso. Al guardar una edición, la API conserva la versión publicada hasta que se publiquen los cambios.

Cada curso muestra sus diez movimientos más recientes, con usuario, fecha y hora, acción y campos o secciones editados. Registra creación, edición con cambios, publicación, desactivación y reactivación. El historial empieza a registrarse desde este cambio.

## Desactivación y API

Los usuarios con permiso de edición pueden desactivar y reactivar un curso publicado desde su vista previa. El listado lo muestra como Inactivo. Los GET de catálogo y detalle conservan el curso y devuelven el booleano `activo`. FCH puede usar `activo: false` para dejar de ofrecer el curso. La reactivación vuelve a ofrecer la última versión publicada.

## Migración y reversión

Requiere revisión técnica por la migración, el historial con el usuario interno y el nuevo POST protegido con permisos y CSRF. La migración agrega el estado al curso y la tabla de historial. Las publicaciones existentes quedan activas inicialmente.

Para revertir el código, conservar la base y respaldar el historial y los estados antes de revertir la migración. La versión anterior de la API no identifica cursos inactivos, por lo que conviene acordar esa reversión con quienes consuman el catálogo si ya hay bajas registradas.


## Verificación

Pasaron 26 pruebas focalizadas del constructor y del registro de rutas, y
las tres pruebas del importador. La migración se aplicó a MySQL local.
Se verificó la desactivación, la reactivación y el historial con un
curso temporal que se revirtió al terminar la prueba.
