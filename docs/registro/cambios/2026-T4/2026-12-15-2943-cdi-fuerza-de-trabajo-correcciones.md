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
  `GRUPOS_SIMEPI_VEN_TRABAJADORES`; nueva `es_solo_lectura_trabajadores`.
- `src/backends/cdi/centrodeinfancia/views.py`: `_TrabajadoresSoloLecturaMixin`
  en alta, edición y baja, y los indicadores `puede_editar_trabajadores` y
  `puede_eliminar_trabajadores` del legajo y de la ficha.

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
  (Administrador, Equipo Nacional, EGP, Referente o Trabajador CDI), vale ese.

El solo lectura se aplica por código, no solo en la semilla: `create_groups` no
quita permisos, y en los ambientes existentes el grupo Analista conserva alta,
edición y baja de trabajadores de antes del #2980.

## Verificación

Ver la descripción del PR para los comandos y resultados.
