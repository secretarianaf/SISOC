# Navegación de correcciones del constructor de cursos

## Alcance

Editor de cursos y bandeja del constructor React en `/v2/cursos/`. La referencia de diseño es la pantalla Con cambios pedidos de DS SISOC Gestión (Verde).

## Comportamiento

- Un curso devuelto abre en el primer paso con una corrección pendiente. Sus módulos desplegables comienzan cerrados y se pueden abrir desde la acción Editar módulo sin volver al inicio de la pantalla.
- El timeline muestra los pasos observados con un indicador rojo de error y los demás con un check verde durante la corrección, independientemente del paso seleccionado.
- El aviso de devolución está dentro del panel del paso. El mensaje general se cita entre comillas y se acompaña de la instrucción de volver a enviar desde el paso 7.
- En la edición de una publicación y en el armado inicial, los checks aparecen al recorrer los pasos completos. Los campos de una publicación conservan sus valores existentes.
- La bandeja incorpora el filtro Con cambios usando el filtro de estado disponible en la API interna.

## Verificación

Pruebas de React en `src/frontends/apps/cursos/src/FlujoCurso.test.tsx` para la apertura del paso observado, la edición sin desplazamiento, el progreso con datos precargados y el filtro Con cambios. Las 15 pruebas del módulo pasaron, al igual que la compilación TypeScript, ESLint y la validación de referencias de documentación.

## Verificación de integración con development

Se corrigió la expectativa del plan de despliegue selectivo a partir de la incorporación de `front_cursos`, y se verificó el servicio independiente. El estado de la fila y del flujo comparte un enum explícito en OpenAPI para que la generación cumpla con `--fail-on-warn`. Los tipos se regeneraron y se verificaron contra su esquema. Los valores JSON de los endpoints de FCH se conservan.

Pasaron 128 pruebas Django de cursos, navegación y despliegue, y las cuatro pruebas de la API del constructor se repitieron con MySQL. También pasaron las 141 pruebas del constructor React y sus paquetes compartidos, las tres de importación de preguntas, la compilación, los chequeos Black, DJLint, Pylint y la verificación de las 3423 rutas registradas de Django sin DEBUG.

La ejecución global de React con Node 22.14.0 registró 2720 pruebas aprobadas, dos fallas intermitentes de Celiaquía y un archivo cuya dependencia JavaScript de Django estaba ausente del contenedor. La ejecución aislada de los archivos de Celiaquía obtuvo 61 pruebas aprobadas con los paquetes de development y con los del constructor. Las 11 pruebas de `PendingSurvey.test.tsx` pasaron al montar su dependencia. La ejecución global registró un resultado fallido y las verificaciones aisladas finalizaron correctamente.
