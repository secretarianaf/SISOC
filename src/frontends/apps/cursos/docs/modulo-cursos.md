# Constructor de cursos de FCH

## Entrada y permisos

La aplicación utiliza el Nuevo DS SISOC (`@sisoc/ui/ds`) y el cliente compartido `@sisoc/api`. Las rutas del constructor y de aprobación son `/v2/cursos/` y `/v2/cursos/para-aprobar/`. Ambas se encuentran en el menú Legajos → FCH según los permisos de acceso.

El permiso `cursos.view_curso` habilita la lectura, `cursos.change_curso` permite editar y enviar, `cursos.add_curso` permite crear junto con el permiso de edición y `cursos.aprobar_curso` permite revisar, publicar, ocultar y mostrar. Cada API verifica sus permisos en Django.

## Flujo y presentación

El curso virtual es la base del armado y PAS es el tipo habilitado. Los pasos del editor incluyen tipo de curso, portada, presentación, módulos, evaluación, cierre y revisión. Los borradores se guardan automáticamente con control de revisión y los cursos devueltos abren en el primer paso observado. Los pasos sin observaciones muestran el check verde durante la corrección.

Las bandejas comparten `DataTable`, `StateChip` y la paginación del servidor. Los cursos publicados pueden tener un borrador independiente que requiere aprobación antes de reemplazar el contenido publicado. Ocultar o mostrar únicamente cambia la visibilidad de la publicación. La vista previa y el historial permiten inspeccionar el curso desde el editor.

Cuando se revisa una actualización, los datos internos, la portada y cada momento modificado presentan los campos afectados en una comparación entre la publicación vigente y la propuesta. Los módulos nuevos y eliminados se identifican explícitamente, y la comparación de preguntas incluye orden, tipo, opciones y respuestas correctas. Los archivos se identifican mediante su ID y se pueden consultar desde ambas versiones. La comparación usa `publicacion_anterior` del detalle interno, reconstruida desde la publicación vigente.

## Contratos y verificación

El contrato interno está en `src/frontends/packages/api/openapi.cursos.yaml`. Para generar los tipos se ejecuta `npm run cursos:types --prefix src/frontends`. El contrato externo de FCH se documenta en `docs/integraciones/cursos_fch_api_local.md`.

Las pruebas de componentes y flujo están en `src/frontends/apps/cursos/src/FlujoCurso.test.tsx` y las de API, permisos, compatibilidad y publicación en `src/backends/sisoc_core/cursos/tests/`.
