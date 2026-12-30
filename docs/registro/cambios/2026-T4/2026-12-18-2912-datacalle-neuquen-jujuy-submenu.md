# Cambio: Neuquén y Jujuy de DataCalle dentro de "1ra convocatoria" (#2912)

## Alcance

En el menú "Tableros", los Power BI de DataCalle están en el submenú "1ra convocatoria" (migración `0010_tablero_subgrupo_menu`). Los de Neuquén (`data-calle-neuquen`) y Jujuy (`data-calle-jujuy`) se cargaron después y quedaron colgando directo del grupo "DataCalle", al lado de "1ra convocatoria" y "2da convocatoria".

- **Migración `0013_datacalle_neuquen_jujuy_primera_convocatoria`:** les pone el submenú "1ra convocatoria", con el mismo criterio que `0010`: solo si están en el grupo "DataCalle" y sin submenú. No pisa un submenú cargado a mano ni toca otros tableros. No cambia accesos: es solo el lugar en el menú.

- **`AGENTS.md` (Alta o cambio de tableros):** una regla nueva. Los tableros de código leen datos de otros módulos, así que si un cambio agrega, quita o renombra estados, campos o rutas que usa un tablero, se actualiza el service del tablero y sus tests en el mismo PR, o se avisa en el PR para que lo revise el equipo de Datos. Motivo: el estado de expediente "FINALIZADO" de Celiaquía se sumó sin ajustar el tablero, que lo contaba como "En proceso".

## Verificación

`test_datacalle_neuquen_jujuy_submenu.py`: Neuquén y Jujuy pasan a "1ra convocatoria"; un submenú cargado a mano, otro grupo y otros tableros quedan como estaban.

## Limitaciones

Si en algún ambiente esos tableros tienen otro slug, la migración no los encuentra y no hace nada; el submenú se puede cargar desde el admin. No se usaron datos reales y no hubo publicación ni despliegue.
