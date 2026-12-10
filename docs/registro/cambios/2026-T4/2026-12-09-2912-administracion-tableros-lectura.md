# Cambio: administración de tableros más clara (#2912)

## Alcance

Las cinco pantallas de "Administración de tableros" (rol "Equipo de Datos") se reorganizan para que se lea quién ve qué sin abrir cada asignación:

- **Catálogo:** resumen arriba (personas con acceso, audiencias, tableros, sin URL y ocultos), tableros agrupados como en el menú, buscador y filtros por cómo usa los accesos y por estado, cantidad de personas y audiencias por tablero y una leyenda de los estados.
- **Personas:** búsqueda por nombre, apellido, usuario o email (todas las palabras), filtros por tablero y por si tiene accesos, una fila por persona con los tableros que ve y sus audiencias.
- **Persona:** "Qué ve hoy" une lo propio y lo que recibe por audiencias, con una fila por tablero: qué parte de los datos ve, por qué y si la asignación tiene efecto. Desde ahí se edita o se quita lo propio de un tablero.
- **Audiencias y audiencia:** cantidad de personas y tableros que da cada audiencia. En la audiencia, editar o quitar un tablero, sumar personas buscando por nombre y cambiar el nombre en una ventana.
- **Todas:** barra de páginas al pie de cada tabla (25, 50 o 100 filas), confirmación antes de quitar, mensajes al guardar y una ayuda guiada que se abre con el botón "?".

## Comportamiento

No cambia quién ve qué: `alcance_efectivo`, las políticas y los permisos quedan igual. El estado que se muestra sale de las mismas reglas que `Tablero.usuario_puede_ver` (`services/estado_asignaciones.py`).

Editar y quitar son acciones nuevas (`accion=editar` y `accion=quitar_tablero`) sobre las mismas rutas de la persona y de la audiencia; no hay rutas nuevas. Editar deja en el tablero exactamente el alcance pedido. Las altas y bajas se hacen de a una (`create` y `delete` por objeto), en una transacción, para que cada una quede en la auditoría. Nunca se tocan las asignaciones de una audiencia al editar a una persona, ni al revés. La ventana Editar muestra junto todo lo que el sujeto tiene en el tablero (todo el país, provincias y CDI se pueden combinar) y al guardar solo se cambia lo distinto: si se modifica una provincia, el CDI no se toca, y un CDI que ya tenía no se vuelve a validar. Quitar todo desde Editar exige la confirmación de la ventana (`quitar_todo`), así un pedido incompleto no borra nada. Si el pedido se rechaza, la pantalla muestra el motivo concreto (por ejemplo, "Seleccione hasta 100 CDI." o "Marque Algunas provincias para elegirlas.") y no un aviso genérico. Un tablero con más de 100 CDI propios no se puede editar desde la ventana: el tope de 100 por pedido se mantiene.

El JavaScript y el CSS van en archivos estáticos propios (`custom/js/administracion_tableros.js` y `custom/css/administracion_tableros.css`). No hay scripts en línea: los datos llegan por `json_script` y el buscador de personas de la audiencia pasó del script en línea al archivo estático.

## Verificación

Pruebas sintéticas nuevas en `test_administracion_lectura.py`: conteos del catálogo, búsqueda, unión de propio y audiencia, editar y quitar con auditoría, rechazo de mezclas, audiencias, barra de páginas y ayuda guiada en cada pantalla. Las pruebas existentes que buscaban los textos anteriores ("Política de alcance activa…") se reescribieron con la misma intención sobre el estado por tablero. Se corrieron las pruebas de `dashboard` y `kernel/tests` con `DJANGO_DEBUG=False`, además de black, pylint y djlint.

## Limitaciones

La carga masiva (pegar una lista de valores o personas) queda para un segundo cambio. La búsqueda de personas para sumar a una audiencia ahora también encuentra por nombre, apellido y email, no solo por usuario. No se usaron datos reales y no hubo publicación ni despliegue.
