# Cambio: portar a React el formulario y la tabla de actividades del espacio (#2914)

## Alcance

El PR #2914 cambió la plantilla Django del formulario de actividades
(`comedores/templates/comedor/actividad_espacio_pwa_form.html`, su formulario
`comedores/forms/actividad_espacio_pwa_form.py` y `actividadEspacioPwa.css`) y la
tabla de actividades de la ficha del comedor (`comedor_detail.html`). Ninguno de
esos cambios se veía: el GET de `/comedores/<pk>/actividades/crear/` y
`/comedores/<pk>/actividades/<pk2>/editar/` lo sirve la ruta React
`src/frontends/apps/sisoc/src/routes/comedorActividades.tsx`, y la ficha es React
(`comedorFicha.tsx`). La plantilla nativa ya no era la que veían las personas.

Se portó lo que #2914 introdujo a esas dos pantallas React:

- Formulario: secciones plegables "Datos de la actividad" y "Días y horarios" con
  el estilo de "Datos del Convenio", campos nuevos "Nombre de fantasía" y
  "Número de personas", y los días como chips agrupados por horario con
  "Nuevo horario" y "Quitar horario". Se quitó el layout anterior en `.card`.
- Ficha: columna "Número de personas", nombre de fantasía bajo la actividad y
  botón "Eliminar" en cada fila gestionable (activas e inactivas).
- API web (`web_api_actividades_espacio.py`, `web_api_comedor_ficha_datos.py`):
  solo agrega claves; no se quita ni cambia ninguna existente.

## Comportamiento

- El POST de React manda, en este orden: `categoria`, `catalogo_actividad`,
  `nombre_fantasia`, `cantidad_personas`, `vigencia_actividad_meses`, por grupo
  `schedule_grupo` y sus `schedule_dias_<clave>`, luego todas las
  `schedule_hora_inicio`, todas las `schedule_hora_fin` y `responsable_actividad`.
  Nunca manda `schedule_dia_actividad` (el formato anterior sigue aceptado por el
  formulario nativo). `nombre_fantasia` y `cantidad_personas` se mandan siempre,
  también vacíos, para que la persona pueda borrarlos; el formulario solo conserva
  lo guardado cuando el campo falta del POST.
- Un grupo es una actividad guardada por cada día marcado, como en la versión
  nativa. Las claves de grupos nuevos son `n<k>` y no chocan con las existentes.
- El payload de `GET`/`POST 400` suma `fields.nombre_fantasia` (con `max_length`),
  `fields.cantidad_personas` (con `min`) y `schedule_groups`
  (`key`, `dias`, `hora_inicio`, `hora_fin`, `errors`). `rows` se mantiene para no
  romper el contrato; React ya no lo usa y exige `schedule_groups` no vacío.
- Cada actividad de la ficha suma `nombre_fantasia`, `cantidad_personas` (con el
  `default_if_none:"-"` nativo) y `eliminar` (URL `actividad_espacio_pwa_eliminar`
  si la persona gestiona actividades). La confirmación de eliminación sigue siendo
  la pantalla Django; el botón es un enlace común.
- Las filas inactivas ya no muestran "-" en Acciones: solo "Eliminar".

## Verificación

- Vitest (`comedorActividades`, `comedorFicha`): 81 tests pasan, incluidos los
  nuevos de secciones, chips, "Nuevo horario"/"Quitar horario", plegado con
  teclado, orden exacto del POST con dos grupos y `nombre_fantasia` vaciado, y la
  tabla de la ficha. Antes de implementar fallaron (validador y tabla).
- `npm run typecheck`, ESLint de los cuatro archivos y `npm run build -w @sisoc/sisoc`
  sin errores.
- Backend: `tests/test_web_api_actividades_espacio_grupos.py` y un caso nuevo en
  `tests/test_web_comedor_ficha.py`; los corre el flujo de validación del PR
  (pytest no se ejecutó en este entorno). `test_web_actividades_espacio_k6.py` no
  se tocó.

## Limitaciones

- No se probó en un navegador real contra Django; la apariencia depende de las
  hojas `comedorFormModerno.css`, `convenioPnud.css` y `actividadEspacioPwa.css`
  servidas desde `/static/custom/css/`.
- La eliminación sigue en una pantalla Django de confirmación.
- `fichaValid` no valida los campos nuevos de la actividad (son opcionales en el
  tipo): un payload viejo sigue renderizando.
