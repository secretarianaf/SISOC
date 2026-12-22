# Cambio: Correcciones de Homologación a los permisos de la Fuerza de Trabajo (#2943)

## Alcance

El área probó en Homologación el PR #2980
(`2026-11-26-2943-cdi-permisos-fuerza-de-trabajo.md`) y pidió dos correcciones:

1. El Director/a o coordinador/a y el Administrativo/a también dan de baja
   trabajadores de su CDI.
2. SIMEPI Analista de datos vuelve a ver trabajadores, **solo lectura**, y los
   descarga en la hoja Trabajadores del Excel de reportes.

Implementado sobre la misma regla del #2980:

- `src/backends/kernel/users/bootstrap/groups_seed.py`: `CDI - Trabajador` suma
  `delete_trabajador`; `SIMEPI - Analista de datos` suma solo `view_trabajador`.
- `src/backends/cdi/centrodeinfancia/access.py`: Analista de datos entra en
  `GRUPOS_SIMEPI_VEN_TRABAJADORES`; la gestión se evalúa aparte por acción y CDI.
- `src/backends/cdi/centrodeinfancia/views.py`: `_GestionTrabajadorCDIMixin`
  en alta, edición y baja, y los indicadores de acciones del legajo y la ficha.

## Comportamiento

- Director/a o coordinador/a y Administrativo/a: ven, cargan, editan y dan de
  baja trabajadores **solo en el CDI donde tienen esa función**. En otro CDI, la
  baja responde 404, igual que la ficha.
- Analista de datos: ve la tarjeta, el contador y la ficha de trabajadores en
  todos los CDI de su alcance, sin los botones de alta, edición ni baja. Por URL,
  el alta, la edición y la baja responden 403, también en las APIs web de React,
  que reutilizan esas vistas. En el Excel recibe la hoja Trabajadores con datos,
  en la variante reducida que ya le correspondía.
- Si un Analista tiene además un grupo que gestiona trabajadores
  (Administrador, Equipo Nacional, EGP, Referente o Trabajador CDI), solo puede
  realizar las acciones que otorga ese grupo dentro de su propio alcance. El
  alcance nacional de lectura no amplía la gestión de un rol local o provincial.
- Cada botón refleja el permiso de su acción. En particular, «Agregar
  trabajador» ya no depende del permiso de edición.

El solo lectura se aplica por código, no solo en la semilla: `create_groups` no
quita permisos, y en los ambientes existentes el grupo Analista conserva alta,
edición y baja de trabajadores de antes del #2980.

## Reversión

Antes de revertir, verificar si el arranque ya sincronizó los grupos. Si lo hizo,
revertir el código no retira las asignaciones persistidas: en una intervención
autorizada, restaurar la asignación previa al despliegue de `delete_trabajador`
en `CDI - Trabajador` y de `view_trabajador` en `SIMEPI - Analista de datos`.
Conservar permisos preexistentes y verificar la matriz efectiva tras la
reversión. Las bajas lógicas ya realizadas no se deshacen al revertir código
ni permisos; evaluar y autorizar cualquier recuperación de registros por separado.

## Verificación

- Pruebas de permisos, vistas y API web con SQLite aislado en Docker: se
  comprobó que los roles combinados mantienen su alcance de consulta y que la
  capacidad de gestión queda ligada al grupo que concede cada acción.
- En Orca, con datos sintéticos: legajo propio con acciones; legajo ajeno y su
  ficha en solo lectura. Se verificó el acceso a la ficha con teclado y la
  consulta de la tarjeta a 390 px. No se efectuaron bajas desde el navegador.
