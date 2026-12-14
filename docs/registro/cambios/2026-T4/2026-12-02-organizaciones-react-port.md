# Cambio: pantallas React de Organizaciones al día con región por proyecto (PR #2915)

## Alcance

El PR #2915 cambió las pantallas nativas de Organizaciones: región y
subzona/aglomerado pasaron de la organización a cada proyecto, se agregó "Editar
código" y el legajo muestra una tarjeta "Proyectos y Convenio"
([registro del cambio nativo](2026-11-14-organizacion-region-por-proyecto.md)).
Las mismas pantallas GET se sirven también en React. Este cambio las alinea, sin
tocar las pantallas nativas:

- Formulario de organización (tarjeta "Datos Abordaje Comunitario"): columnas
  Región y Subzona/Aglomerado por proyecto, alta con región y subzona propuestas
  desde la región anterior, aviso de región anterior, "Editar código" y textos
  "Territorial/Supervisor"
  (`src/frontends/apps/sisoc/src/routes/organizacionesForm.tsx`).
- Legajo: la tarjeta "Proyectos y Convenio" reemplaza a "Datos de Región",
  "Proyectos" y "Datos de Convenio"
  (`src/frontends/apps/sisoc/src/routes/organizacionLegajoDatos.tsx`,
  `src/frontends/apps/sisoc/src/routes/organizacionLegajoPagina.tsx`,
  `src/backends/comedores/gestion_organizaciones/web_api_legajo.py`,
  `src/backends/comedores/gestion_organizaciones/web_api_legajo_pagina.py`).
- Pantalla de convenio: Región y "Subzona/Aglomerado" salen del proyecto
  (`src/frontends/apps/sisoc/src/routes/organizacionConvenio.tsx`,
  `src/backends/comedores/gestion_organizaciones/web_api_convenio.py`).

## Comportamiento

- Formulario: cada proyecto tiene sus selectores de región y subzona; la subzona
  se filtra por la región y se limpia si la nueva región no la incluye. El POST
  envía `proyectos_lineas` con `region` y `subzona` por fila y ya no envía
  `region_abordaje` ni `subzona_abordaje`. Un proyecto quitado vuelve con su
  región guardada si no se elige otra. El código repetido se rechaza sin
  distinguir mayúsculas ("El proyecto ya fue agregado.").
- "Editar código": un proyecto guardado enlaza a su pantalla nativa
  (`/organizaciones/proyectos/<id>/codigo/`); uno nuevo se corrige en la misma
  celda (Aplicar/Cancelar, Enter y Escape) conservando línea, región, subzona y
  territoriales/supervisores.
- Corrección de un defecto previo: el enlace "Cargar/Editar convenio" del
  formulario apuntaba a `/organizaciones/proyecto/<id>/convenio` (sin la "s" ni
  la barra final) y no coincidía con `urls.py`; ahora apunta a
  `/organizaciones/proyectos/<id>/convenio/`.
- Legajo: una sola tarjeta por línea (o "Proyectos" sin línea, sin convenio) con
  una fila desplegable por proyecto, el aviso de región anterior y de
  territoriales/supervisores sin proyecto. La API envía el bloque
  `proyectos_convenio` y deja de enviar `region`, `proyectos` y `convenios`.
- API del formulario: se quitó el campo `subzonas` de primer nivel; el catálogo
  llega en `data.regiones`, `data.subzonas`, `data.inactivos_region` y
  `data.region_anterior`, que ya armaba el formulario nativo.
- Sin cambio en React: los filtros de los listados de Organizaciones y Comedores
  (muestran la configuración que arma el backend, que ya trae Programa, Región y
  Subzona/Aglomerado) y la pantalla "Editar código" de un proyecto guardado, que
  sigue siendo la nativa.

## Verificación

Local:

- Vitest de `organizacion*` (formulario, legajo, convenio): se escribieron
  primero los tests nuevos de React y se vieron fallar antes de implementar.
- `npm run typecheck`, `eslint` de los archivos tocados y
  `npm run build -w @sisoc/sisoc`.
- Backend en Docker, carpeta `src/backends/comedores/gestion_organizaciones/`
  completa (incluye los tests nativos): tests nuevos del bloque
  `proyectos_convenio`, del convenio con región por proyecto, del formulario
  (`regiones`, `subzonas`, `region_anterior`, sin `region_abordaje`), del POST con
  región y subzona por proyecto y de las etiquetas del filtro; `black`.

Límites:

- No se probó en un navegador real; el comportamiento del formulario se verificó
  con tests de componentes.
- Al reabrir el formulario tras un error de validación (400) la tabla de
  proyectos conserva el estado en pantalla; no se rehidrata desde `proyectos_lineas`.
