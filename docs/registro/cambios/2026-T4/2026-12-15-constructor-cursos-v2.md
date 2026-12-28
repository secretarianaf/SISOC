# Constructor de cursos y aprobación en FCH

Este registro describe la primera implementación. El comportamiento vigente de publicación, visibilidad, bandejas y correcciones se actualizó en los registros [publicación y versiones](2026-12-21-publicacion-versiones-constructor-cursos.md), [paginación y chips](2026-12-21-paginacion-chips-bandejas-cursos.md) y [navegación de correcciones](2026-12-22-navegacion-correcciones-cursos.md).

## Alcance

Legajos → FCH tiene dos entradas. **Constructor de Cursos** abre `/v2/cursos/` y **Cursos para aprobar** abre `/v2/cursos/para-aprobar/`. La app React independiente sigue el montaje de PAS back office y usa el tema, el marco y los componentes compartidos del Nuevo DS SISOC, como Celiaquía.

El armado común del curso virtual se usa como base. PAS es el único tipo habilitado y agrega el campo de puntaje y el aviso correspondiente en el cierre. La categoría viene del programa del curso y el nombre interno convierte los espacios en guiones y quita las tildes. El constructor conserva los recorridos en texto y permite elegir selección simple o múltiple por pregunta. En evaluación, una pregunta múltiple admite una o más respuestas correctas. En la encuesta de cierre, la selección múltiple permite que quien cursa elija una o más opciones.

El borrador se guarda automáticamente. Si el equipo pide cambios, el indicador amarillo señala el paso observado. Revisión se habilita cuando se resuelven todos los comentarios. Al marcar un momento como revisado, la bandeja lo cierra y abre el siguiente.

Ambas bandejas muestran la columna Publicado. El rojo indica que el curso no está disponible en FCH. El amarillo indica que sigue disponible la versión anterior mientras se corrigen o revisan cambios. El verde indica que está publicado y al día. El filtro Publicados reúne los cursos en verde.

Desactivar retira el curso de FCH y conserva su contenido e historial. La edición conserva el estado Desactivado hasta que se envía a revisión. Una nueva aprobación vuelve a activar y publicar el curso. El historial se despliega al final de la vista de solo lectura del Constructor.

## Persistencia y permisos

- `CursoFlujo` guarda el borrador parcial, su revisión, el estado, la fecha de envío y la devolución. Las escrituras validan la revisión frente a ediciones concurrentes. `CursoAdjunto` conserva las imágenes y los PDF de cada curso. La publicación sigue pasando por `publicar_curso`.
- Con `cursos.view_curso` se puede ver el constructor. Editar y enviar requieren `cursos.change_curso`, y crear requiere además `cursos.add_curso`. Revisar, devolver y publicar desde la bandeja requieren el nuevo permiso `cursos.aprobar_curso` junto con `cursos.view_curso`. La migración crea el permiso con el flujo normal de Django. La asignación a grupos se realiza desde la administración de permisos.
- La ruta anterior `/cursos/` sigue disponible para los cursos que aún no se editaron en v2. Cuando un curso adopta el flujo nuevo, su edición y publicación pasan por el Constructor y la bandeja de aprobación. Los destinatarios de la API de catálogo siguen accediendo mediante su clave.

## Contrato del curso

El listado externo conserva `id`, `programa`, `titulo`, `descripcion`, `puntos`, `activo` y `publicado_en`. El detalle conserva además `presentacion`, `objetivos`, `recorrido`, `video_integrador`, `materiales` y `evaluacion`, incluidos los identificadores de materiales y preguntas.

El detalle de los cursos publicados desde v2 suma estos campos.

| Campo | Contenido |
| --- | --- |
| `tipo_curso` | Identificador de la variante del constructor, actualmente `pas`. |
| `categoria`, `destino_volver`, `nombre_interno`, `prefijo_constancia` | Datos de configuración del curso y su constancia. `categoria` deriva del programa. `destino_volver` conserva el valor anterior por compatibilidad y se quitó del formulario. |
| `imagen_portada`, `mapa_recorrido_pdf` | Referencias con `id`, `nombre` y `url`. |
| `modulos` | Módulos ordenados con el ID del material, título, subtítulo, descripción, tipo, enlace y referencia al PDF si se adjuntó uno. La colección `materiales` conserva su forma anterior. |
| `encuesta_cierre` | Título, bajada y preguntas ordenadas con tipo y opciones. `seleccion` corresponde a selección simple y `seleccion_multiple` a selección múltiple. |
| `constancia` | Condición y texto de la constancia. |

Los recursos referenciados en el detalle se descargan con la misma autenticación del catálogo por `/api/cursos/<id>/adjuntos/<uuid>/`. El aviso de puntos PAS se deriva de `puntos`. La nota de envío, el progreso de revisión y los comentarios son datos de la API interna. Los cursos publicados anteriormente incorporan los campos nuevos cuando se completan y publican por v2.

La API interna de sesión está en `/api/cursos/constructor/`. Su contrato es `src/frontends/packages/api/openapi.cursos.yaml` y los tipos se regeneran con `npm run cursos:types --prefix src/frontends`.

El listado y el detalle internos incorporan `estado_publicacion`, y las filas llevan `revision` para desactivar sin pisar una edición concurrente. El listado acepta `publicados=true` y devuelve su contador. Las acciones aceptan `desactivar` y el recurso `/<id>/historial/` pagina los cambios del curso. El borrador expone `preguntas[].tipo`, con `simple` o `multiple`. La evaluación publicada ya tenía ese campo, así que el JSON de FCH mantiene su estructura. El curso desactivado conserva la última versión publicada con `activo: false` en el catálogo y el detalle externos.

La evaluación publicada conserva el tipo configurado. Una pregunta de tipo `multiple` puede tener un solo índice en `correctas`. En el detalle publicado, la encuesta incorpora el valor `seleccion_multiple` en `encuesta_cierre.preguntas[].tipo`.

## Verificación

Se validó la generación del esquema OpenAPI y sus tipos, la compilación de la aplicación React y la aplicación de la migración `cursos.0006_constructor_v2`.

Las pruebas Django cubren permisos, CSRF, adjuntos, revisiones en conflicto, devolución y reenvío, conservación de la versión publicada, desactivación, reactivación e historial. Las pruebas React cubren selección múltiple, el bloqueo de Revisión, el avance entre momentos, el filtro Publicados, la confirmación al desactivar y la apertura del historial.

La función `crear_casos_locales()` de `cursos.tests.casos_locales` genera seis cursos ficticios con el prefijo `[PRUEBA CURSOS V2]` para verificar el flujo en un entorno de desarrollo. Los casos de prueba cubren borrador incompleto, pendiente, con correcciones, publicación vigente, publicación con cambios en revisión y curso oculto. En el caso de publicación con cambios en revisión, la versión publicada otorga 30 puntos y el borrador enviado otorga 55. La función conserva los casos existentes al volver a ejecutarse.

## Correcciones de la revisión del PR

- La búsqueda y el orden por título de la bandeja no distinguen mayúsculas. El título sale de un JSON y en MySQL llega con collation binaria, por eso se compara en minúsculas. Verificado con SQLite; no se ejecutó contra MySQL.
- El editor y la revisión esperan el detalle vigente del servidor antes de mostrarse, en lugar de partir de la copia en caché.
- La publicación recorta las opciones de la encuesta, descarta vacías y duplicadas, y las vacía en preguntas que no son de selección.
