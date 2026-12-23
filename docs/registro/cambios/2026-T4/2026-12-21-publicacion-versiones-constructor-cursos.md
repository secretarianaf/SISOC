# Publicación, versiones y ocultamiento del constructor de cursos

## Alcance

Actualización del constructor PAS en `/v2/cursos/` y de la bandeja `/v2/cursos/para-aprobar/` según el diseño de Figma DS SISOC Gestión (Verde), de diciembre de 2026.

## Comportamiento

- El listado usa los estados visibles Publicado y Oculto, con el estado de la versión en revisión debajo del chip cuando corresponde. El nombre abre el curso, y desaparece el semáforo y la acción Ver.
- Quien tiene el permiso existente `cursos.aprobar_curso` puede ocultar o mostrar una publicación. El aviso permite deshacer la operación. Ocultos muestra la fecha del último ocultamiento, obtenida del historial.
- La edición usa `CursoFlujo.borrador`, mientras que `Curso.publicacion` conserva el contenido aprobado que consume FCH. Descartar restaura el borrador desde esa publicación, limpia revisiones y devolución, y registra el cambio. La publicación posterior reemplaza el contenido bajo el mismo ID de curso.
- La revisión compara los seis pasos y los momentos del recorrido con la publicación vigente. Se señalan los elementos modificados, incluidos los módulos retirados. Las observaciones aparecen dentro del módulo que requiere corrección.
- En la bandeja de aprobación, cada elemento modificado permite comparar sus campos entre el contenido publicado actualmente y el cambio propuesto. Los módulos nuevos, eliminados y reordenados se distinguen, y las preguntas se comparan por identificador, enunciado, tipo, orden, opciones y respuestas correctas.
- La vista previa se presenta dentro del constructor, con los momentos desplegables en orden. El enlace a la edición y la navegación por pasos usan los componentes del DS.

## Contrato de API

Los endpoints públicos de FCH (`/api/cursos/`, `/api/cursos/<id>/` y `/api/cursos/<id>/adjuntos/<uuid>/`) conservan su estructura. Ocultar y mostrar actualizan `activo`, y el detalle y los adjuntos siguen disponibles para quienes ya iniciaron el curso. FCH aplica la visibilidad y las restricciones de nuevas inscripciones en su catálogo.

El contrato interno del constructor (`/api/cursos/constructor/`) agrega `estado_flujo`, `tiene_publicacion`, `publicado_en`, `ocultado_en`, `pasos[].modificado` y `momentos[].modificado`. El listado acepta `ocultos=true` y `en_revision=true`, con sus respectivos contadores, y `publicados=true` incluye todas las publicaciones visibles. La acción de visibilidad acepta `ocultar` y `mostrar`, e incorpora `descartar` para una publicación con una versión en edición o revisión. Se conserva `desactivar` como alias de ocultar sujeto al permiso de aprobación.

El detalle interno agrega `publicacion_anterior`, con el contenido de la publicación vigente usando la misma estructura que `borrador`, o `null` si el curso nunca se publicó. Únicamente se utiliza para comparar la propuesta con el contenido vigente. El contrato de FCH conserva sus campos.

## Verificación

Pruebas de publicación, revisión, permisos, descarte, historial y navegación en `src/backends/sisoc_core/cursos/tests/test_constructor_v2.py` y `src/frontends/apps/cursos/src/FlujoCurso.test.tsx`. La suite de cursos Django obtuvo 36 pruebas aprobadas y la suite React, 10. TypeScript, ESLint y la validación de referencias de documentación también se ejecutaron correctamente.

La referencia visual y funcional es el diseño DS SISOC Gestión (Verde) de Figma, en los flujos Curso PAS, Con cambios pedidos, Versión nueva de un curso publicado y Quien aprueba. El contrato con FCH está descrito en `docs/integraciones/cursos_fch_api_local.md`.
