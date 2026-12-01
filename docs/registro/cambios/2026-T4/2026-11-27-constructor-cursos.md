# Cambio: Constructor de cursos en Administración del sistema

## Alcance

SISOC incorpora la sección Cursos en Administración del sistema. La pantalla
inicial pide elegir el programa y ofrece PAS como primera opción. El constructor
vive en `src/backends/sisoc_core/cursos/` y sigue el patrón de navegación de
Encuestas.

## Comportamiento

El formulario común permite crear, guardar, editar y previsualizar un borrador
con descripción, presentación, objetivos, recorrido, materiales y evaluación.
Los materiales se incorporan mediante enlaces HTTP o HTTPS a PDF o video.
PAS agrega el valor obligatorio del curso, expresado en puntos enteros desde
cero. Se guarda con el borrador y queda disponible para la integración futura
con las métricas de Formación PAS.

El botón Volver de las pantallas lo pone la plantilla común; el formulario
ofrece Cancelar junto a Guardar. El menú marca Cursos como activo solo en las
rutas que empiezan con `cursos/`, no en las de cursos de VAT.

La publicación hacia FCH, los endpoints de catálogo y detalle y el cómputo por
titular corresponden a la integración posterior.

## Permisos y migración

Requiere revisión técnica por la migración inicial y el acceso a las pantallas.
La migración crea el modelo Curso. Los permisos Django `cursos.view_curso`,
`cursos.add_curso` y `cursos.change_curso` habilitan respectivamente la
consulta, el alta y la edición. El alta y la edición requieren además el
permiso de consulta.

## Verificación manual

1. Con permisos de lectura, alta y edición, entrar a Administración del
   sistema → Cursos, elegir PAS y crear un curso. Agregar un material, una
   pregunta y un valor de 40 puntos.
2. Guardar el borrador y revisar el título, el material, la pregunta y los
   puntos en la vista previa. Editar el borrador y verificar el cambio.
3. Intentar guardar un curso con puntos negativos y confirmar que aparece un
   error. Con un usuario con permiso de consulta, comprobar que no puede
   abrir la pantalla de edición.

La aceptación visual queda pendiente.


## Verificación automatizada

Pasaron las 22 pruebas focalizadas del constructor y del menú, y la prueba de
consistencia del registro de URLs. La corrida del constructor y del menú
midió un 98 % de cobertura en el paquete `cursos`. Django confirmó que el
modelo coincide con su migración inicial.
