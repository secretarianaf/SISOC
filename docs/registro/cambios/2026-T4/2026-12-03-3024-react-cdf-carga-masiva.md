# Cambio: carga masiva de preinscriptos de CDF en React, con rediseño de UX (#3024)

## Alcance

El issue #3024 pidió mejorar la experiencia de las tres pantallas de la carga
masiva de preinscriptos (#2939): historial y subida, vista del lote y edición de
una fila. Se portaron a React con un diseño nuevo, junto con el registro de
ediciones del lote.

- API de solo lectura: `src/backends/cdf/centrodefamilia/web_api_carga_masiva.py`
  (rutas en `web_api_carga_masiva_urls.py`, montadas en
  `src/backends/cdf/cdf_runtime/web_api_urls.py`). Cada endpoint corre la vista
  nativa de `views/carga_masiva.py` y proyecta su contexto.
- Entradas React con las guardas nativas:
  `src/backends/cdf/centrodefamilia/web_preview_carga_masiva.py`, registradas en
  `REGISTRO["cdf"]` de `src/backends/kernel/core/react_activation.py`.
- Pantallas: `src/frontends/apps/sisoc/src/routes/cdfCargaMasiva.tsx`. Estilos
  nuevos bajo `.cdf-cm` en `src/backends/kernel/static/custom/css/cdf.css`.
- `renderCdf` (`routes/cdfFrame.tsx`) acepta `backHref` para fijar el destino de
  «Volver».
- Guardado nativo de una fila (`CargaMasivaFilaEditarView.post`): el mensaje
  dice cómo quedó la fila después de revalidarla y, si el POST trae
  `siguiente`, redirige a la próxima fila con error del lote
  (`siguiente_fila_con_error` en `services/carga_masiva/lotes.py`) o al lote
  si no queda otra.

Se hizo como las pantallas React de Informe Cabal
(`web_api_informecabal.py`, `web_preview_informecabal.py`,
`routes/cdfInformeCabal.tsx`): GET en React y acciones nativas.

## Comportamiento

- **Permisos sin cambios:** la API y las entradas exigen el rol
  `auth.role_cdf_carga_masiva`, igual que las URLs nativas. Un lote o fila
  inexistente da 404 y una página de historial inválida, también.
- **Acciones nativas:** subir, confirmar, eliminar, deshacer, quitar fila y
  guardar fila siguen siendo POST de formulario a las URLs nativas, con sus
  mensajes. Las descargas (plantilla, archivo original, filas con error,
  comprobante) y la verificación con RENAPER (JSON por tandas) siguen nativas.
- **Historial y subida:** tres pasos numerados, botón para descargar la
  plantilla y zona de subida que acepta arrastrar el archivo. Antes de enviar se
  controla la extensión `.xlsx` y el tamaño máximo. Cada lote muestra los
  totales como chips de color, una acción principal («Revisar» o «Ver lote») y
  el resto en un menú «Más».
- **Vista del lote:** «Confirmar carga» es la acción principal y, si está
  deshabilitada, muestra el motivo debajo. Las acciones secundarias van en
  «Más acciones». Los filtros por estado son pestañas con su contador dentro
  de la tabla. El estado de RENAPER y el aviso de filas con error son franjas
  compactas con su acción («Reintentar», «Ver filas con error»). En los motivos, los errores aparecen antes que las
  advertencias y cada uno lleva su ícono. La confirmación y las acciones
  destructivas se piden en un modal.
- **Edición de fila:** el encabezado muestra la persona de la fila. Arriba va la
  tarjeta «Campos a corregir», con los campos que tienen error (impiden cargar
  la fila) o advertencia (la fila se carga sin ese dato), editables ahí mismo.
  El resto de los datos se agrupa en secciones plegables, que arrancan cerradas
  y muestran cuántos campos tienen dato. Los campos de valores fijos (sexo,
  sí/no, niveles educativos, vínculo) son listas; la actividad preferida se
  elige con casillas, la provincia tiene sugerencias y la fecha indica su
  formato. Cada campo modificado se marca y muestra el valor del archivo; la
  barra fija cuenta los cambios sin guardar y el navegador avisa antes de salir
  con cambios. Si hay otras filas con error, «Guardar y seguir con la próxima»
  guarda y abre la siguiente. El valor `siguiente` viaja en un campo oculto que
  se habilita al enviar con ese botón: los botones se deshabilitan mientras se
  guarda y el navegador no envía el nombre de un botón deshabilitado.
- **Datos intactos al guardar sin cambios:** si el texto guardado coincide con
  una opción (sin importar mayúsculas ni tildes), la lista conserva ese texto
  como valor. Un valor que no coincide con ninguna opción se muestra marcado
  como «valor no válido». La celda de opciones múltiples se envía tal cual
  mientras no se toquen las casillas. Así, guardar una fila sin modificarla no
  registra ediciones.
- **Ediciones:** paginadas de a 50 (antes eran todas en una página).
- **Preinscripción individual** (`routes/cdfPreinscripcion.tsx`): el mismo
  lenguaje visual. Tiene encabezado, indicador de tres pasos (buscar, datos del
  preinscripto, responsable), tarjetas con título para cada búsqueda y
  formulario, etiquetas en los buscadores de CUIL y DNI, y una barra fija con
  «Cancelar» y «Confirmar Preinscripción». Se conservan los ids, los controles y
  la lógica (búsquedas, RENAPER, geografía y POST).
- Con `REACT_VERTICALES_ACTIVAS=ninguna`, o sin build, se siguen sirviendo los
  templates Django, que no se modificaron.

## Verificación

- `src/backends/cdf/tests/test_web_cdf_carga_masiva.py`: 13 tests (guard por
  rol, proyección de cada pantalla, opciones que conservan el valor, redirección
  de una fila no editable, paginación de ediciones, mensaje al guardar,
  «Guardar y seguir» con y sin otras filas con error, y paridad de las entradas React con las URLs nativas). Pasan en Docker.
- `pytest src/backends/cdf src/backends/kernel/tests/test_react_activation.py`
  con `SISOC_REACT_BUILD_DIR` vacío, como en CI: 408 pasan. Fallan 2 tests N+1
  del admin de CDF, que también fallan en local sin este cambio. Con el build
  local montado fallan además los tests de pantallas nativas ya portadas a
  React, tanto con este cambio como sin él.
- `cdfCargaMasiva.test.tsx`: 12 tests; `cdfPreinscripcion.test.tsx` (9) sigue
  pasando con el título nuevo del buscador. La suite completa de `apps/sisoc` pasa
  2032 de 2032. `tsc` y `eslint` sin errores.
- `black` y `pylint` (10/10) sobre los archivos Python tocados.
- Pendiente: la prueba manual en la UI.
