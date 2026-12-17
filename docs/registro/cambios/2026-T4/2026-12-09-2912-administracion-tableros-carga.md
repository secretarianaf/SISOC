# Cambio: administración de tableros, cargar más rápido (#2912)

## Alcance

Segundo cambio sobre "Administración de tableros" (rol "Equipo de Datos"), para dar accesos de a muchos:

- **Lotes sin fallar por repetidos:** al dar varios tableros × territorios, lo que ya existía se deja como estaba y se crea solo lo que falta. El mensaje dice cuántas se crearon y cuántas ya estaban.
- **Pegar una lista de personas:** en la audiencia y en "Dar acceso a varias personas" se puede pegar una lista de usuarios o emails (una columna de Excel sirve). Se buscan por coincidencia exacta, sin importar mayúsculas; el usuario gana sobre el email y un email compartido por varias cuentas se informa como ambiguo. Lo que no se encontró queda en el cuadro para corregirlo.
- **Pegar una lista de CDI:** donde se elige CDI se pueden pegar números o nombres exactos.
- **Dar acceso a varias personas a la vez:** en la pantalla Personas, hasta 100 personas y 1000 asignaciones por vez, en una transacción.
- **Ficha del tablero (nueva):** desde el catálogo, el número de personas abre una pantalla con dónde está el tablero, cómo usa los accesos, quién lo ve por su cuenta y qué audiencias lo dan. Desde ahí se edita o se quita cada acceso, se da a personas o a una audiencia y se puede crear una audiencia, que vuelve ya elegida para darle el tablero.
- **Formulario por pasos:** dar acceso (persona, audiencia, varias personas y ficha del tablero) va por pasos numerados: personas o audiencia, tableros en casillas agrupadas como el menú (con buscador y "marcar todos" por grupo, y lo que ya tiene marcado como "ya ve"), y qué parte de los datos. Abajo muestra cuántas asignaciones se van a dar y avisa si un tablero no aplica el alcance elegido.

## Comportamiento

No cambia quién ve qué: `alcance_efectivo`, las políticas y los permisos quedan igual. Las altas siguen siendo de a una (`create` por objeto) para que queden en la auditoría.

Rutas nuevas, todas con el mismo control de rol que el resto de la administración:

- `dashboard/administracion/datos/tableros/<id>/` (ficha del tablero);
- `…/datos/usuarios/asignar/` (dar acceso a varias personas, solo POST);
- `…/datos/usuarios/buscar/` (buscador de personas);
- `…/datos/usuarios/resolver/` y `…/datos/cdi/resolver/` (resolver listas pegadas, solo POST, con tope de valores y de largo).

El regreso después de dar acceso a varias personas (`next`) se valida con `url_has_allowed_host_and_scheme`. El script en línea que tenía el formulario de lote pasó al archivo estático `custom/js/administracion_tableros.js`; no quedan scripts en línea.

## Verificación

Pruebas sintéticas nuevas en `test_pegado_listas.py`, `test_asignacion_masiva.py` y `test_accesos_tablero.py`: permisos, cuerpos inválidos, resolución exacta, topes, combinaciones de personas × tableros × territorios, regreso validado, ficha del tablero (editar y quitar tocan solo ese sujeto y ese tablero, dar a una audiencia, crear audiencia) y formulario por pasos.

Una prueba existente cambió de intención: `test_asignaciones_lote.py` esperaba que un lote con una combinación repetida fallara entero; ahora se llama `test_lote_provincial_auditado_atomico_y_sin_fallar_por_repetidos` y espera que lo repetido se saltee y se cree el resto. Es el cambio de comportamiento pedido.

Se corrieron las pruebas de `dashboard` y `kernel/tests` con `DJANGO_DEBUG=False`, además de black, pylint y djlint.

## Limitaciones

La búsqueda de CDI por nombre distingue tildes (la del servicio de CDI): "JARDIN DEL SOL" no encuentra "Jardín del Sol". El número de CDI siempre funciona. No se usaron datos reales y no hubo publicación ni despliegue.
