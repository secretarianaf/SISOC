# 2026-12-11 - Lotes principales, complementarios y períodos de pago (#2926, RF-4)

## Contexto

- El issue #2926 pide poder cargar un expediente parcial o complementario (pedido 4). Después de los PRs #2897 (eliminar y deshacer lotes) y #2987 (convenios de 6 y 12 meses, ver `docs/registro/cambios/2026-T4/2026-11-27-2926-convenios-6-12-meses.md`), el RF-4 seguía pendiente: no existía el tipo de lote ni el período.
- Las ausencias se contaban por lote, en orden de subida. Un archivo con pocos comedores, cargado como "complementario" de un mes que ya tenía su carga, hacía que todos los comedores que no estaban en él sumaran una ausencia, aunque hubieran cobrado ese mes.
- Este cambio cubre el RF-4 y las reglas de estado que dependen de él (la sección "Reglas de estado" del issue y RF-3.4 y RF-3.5). El borrador editable (RF-2) sigue pendiente.

## Cambios aplicados

- Modelo `PeriodoPago` (mes y año de pago, único por par) con cierre: `cerrado_en` y `cerrado_por`, la principal que lo cerró. En `src/backends/comedores/importarexpediente/models.py`.
- `ArchivosImportados` suma `tipo_lote` (principal o complementario), `lote_principal`, `motivo_complementario` y `periodo`.
- Subida (`ImportExpedientesView`): se elige el tipo. Un complementario pide la principal y el motivo; las principales que se ofrecen son las importadas con período abierto. Las reglas viven en `src/backends/comedores/importarexpediente/periodos.py`:
  - una sola principal por período, tomando en cuenta también las principales sin importar. La lectura del archivo ocurre antes de tomar el bloqueo de importaciones; dentro del bloqueo se vuelve a consultar la principal elegida y se valida y guarda el lote;
  - no se carga una principal de un período anterior al de la última principal importada;
  - el complementario es del mismo período que su principal y esa principal tiene que estar importada con el período abierto;
  - un archivo sin mes y año de pago legibles se rechaza;
  - por fila, es error un mes y año de pago distinto del período del lote, y también un comedor que ya figura en otro lote importado del mismo período;
  - el número de expediente solo puede compartirse entre un complementario y su principal elegida. Una cabecera de otro lote, un expediente ajeno o sin lote, o un expediente también vinculado a otro lote impide compartir ese número. Las filas del mismo archivo pueden usar un mismo número.
- Confirmación (`ImportDatosView`): se vuelven a revisar el período y los números de expediente dentro del bloqueo, porque desde la subida se pudieron importar otros lotes. Se rechaza el lote completo si hay un conflicto con su número principal o con las reglas del período (409 en la API web); un conflicto en un número secundario queda como error de fila y no se importa esa fila.
- Estados (`aplicar_estados_por_lote` en `services.py`):
  - los comedores del lote pasan a "En ejecución" como antes, tanto en una principal como en un complementario;
  - al confirmar una principal, antes se cierran los períodos anteriores que estaban abiertos y se evalúan sus ausencias, contadas por período. Los comedores que figuran en la principal nueva no se evalúan, porque igual quedan "En ejecución";
  - un complementario nunca genera ausencias;
  - el conteo sigue empezando en la última vez que el comedor estuvo "En ejecución" o en su alta. Si eso ocurrió después de la carga del período que se cierra, ese período no le cuenta como ausencia.
- Deshacer: una principal con complementarios importados no se puede deshacer hasta deshacerlos (RF-3.4). Deshacer una principal reabre los períodos que cerró y revierte sus ausencias, que quedaron registradas como cambios de ese lote (RF-3.5).
- Pantallas Django y React: el formulario de subida tiene tipo, principal y motivo (los dos últimos solo se ven en un complementario). El listado suma la columna "Tipo". El detalle muestra tipo, período (abierto o cerrado), principal asociada y motivo.
- Migración `importarexpediente.0019`: los lotes existentes pasan a ser principales y se asocian a su período, tomado del lote o de sus expedientes importados. Los períodos importados quedan cerrados, salvo el último.

## RF-5: campos de domicilio de la plantilla

- El issue pide sacar de la plantilla Provincia, Partido, Municipio, Localidad, Barrio, Calle, Altura, Entre calle 1, Entre calle 2, MZ y Lote.
- No hizo falta cambiar código: `HEADER_MAP` (`src/backends/comedores/importarexpediente/services.py`) no mapea ninguna de esas columnas y `ExpedientePago` no tiene campos de domicilio. Si vienen en el archivo se ignoran, y si no vienen el archivo se importa igual.
- Se sumaron tests en `test_import_flow.py` que fijan este comportamiento: las columnas de domicilio no se leen, y la plantilla nueva sin ellas importa igual que la anterior.

## Planilla de ejemplo para descargar

- El listado de "Importar Expedientes" (Django y React) tiene el botón "Descargar planilla de ejemplo". Baja `ejemplo_expedientes_de_pago.xlsx` desde `/importarexpedientes/plantilla/` (`DescargarPlantillaView`), con el mismo permiso que el listado (`importarexpediente.view_archivosimportados`).
- El Excel se genera al momento (`src/backends/comedores/importarexpediente/plantilla.py`). Tiene dos hojas:
  - "Expedientes", con las cabeceras que reconoce el importador y una fila de ejemplo, sin los campos de domicilio;
  - "Instrucciones", con cada columna, si es obligatoria, qué va en ella y las reglas de principal y complementario.
- `src/backends/comedores/importarexpediente/tests/test_plantilla.py` verifica que el importador reconozca todas las columnas y que la planilla, con un ID de comedor real, se suba e importe sin errores. Si cambian las reglas del archivo, ese test avisa que hay que actualizar la planilla.
- Ruta nueva dentro del prefijo `importarexpedientes/`, que ya existía: se regeneró `src/backends/config/url_registry.json` con `generar_registro_urls`. Se descartaron las entradas `media/` y `static/` que agrega el entorno local con DEBUG.

## Decisiones tomadas en el desarrollo

Las tomó el agente que implementó el cambio, sobre las decisiones abiertas del issue (sección 8). La revisión conserva los lotes y estados históricos y aplica la unicidad a nuevas importaciones.

- Al migrar, se cerraron todos los períodos importados menos el último, porque el sistema anterior ya había evaluado sus ausencias al importar cada lote. El último queda abierto para poder sumarle un complementario. Cuando se cierre con la principal siguiente, se reevalúan sus ausencias. El resultado es el mismo porque el conteo es idempotente y `registrar_cambio_estado` no repite un estado igual.
- El motivo del complementario es opcional, según RF-4. La principal asociada sigue siendo obligatoria.
- La regla de "fila de otro período" se aplica también a las principales, no solo a los complementarios.

- Se conserva el reinicio del conteo de ausencias cuando un comedor vuelve manualmente a «En ejecución». No se recalculan estados históricos.
- No se permite deshacer la última principal si las reglas de confirmación impedirían volver a importarla: por ejemplo, si hay otra principal en el mismo período o el período es desconocido. Se preservan sus expedientes y estados.

## Impacto esperado

- Ya no se pueden subir dos principales del mismo mes y año. Para sumar comedores a un mes se usa un complementario.
- Las ausencias de un mes se marcan recién al confirmar la principal del mes siguiente, no al importar el lote del mismo mes.

## Validación

- `src/backends/comedores/importarexpediente/tests/test_lotes_periodos.py`: CA-8 a CA-17 y CA-19, ausencias por período y no por lote, motivo opcional y principal obligatoria, fila de otro período, archivo sin período y la migración de datos.
- Se ajustaron a la regla nueva los tests de `test_import_flow.py`, `test_ajax_endpoints.py`, `test_validation_edges.py` y `test_web_importarexpedientes_api.py` que subían varios lotes del mismo mes o esperaban ausencias al importar. Se sumaron tests de la API web para el tipo de lote y el 409 al confirmar.
- `pytest src/backends/comedores/importarexpediente` (SQLite local): 124 pasan, 3 omitidos (MySQL). `makemigrations --check` sin cambios. `black`, `pylint` y `djlint` sobre los archivos tocados.
- Front v2 (`src/frontends/apps/sisoc/src/routes/importarExpedientes.test.tsx`): columna "Tipo", campos del complementario que se muestran según el tipo y resumen del lote en el detalle. `typecheck`, `eslint` y `vitest` del archivo pasan (corridos en un contenedor `node:22.14.0`).
- Los endpoints tocados no están en los esquemas OpenAPI de `src/frontends/packages/api/`, así que no hubo que regenerar nada.
- La corrección de RF-4.4 y RF-4.6 verifica que dos subidas concurrentes no puedan crear dos principales y que la prueba de deshacer use dos lotes de períodos distintos. Las pruebas de SQLite cubren la titularidad de los números de expediente, el 409 cuando el número principal se ocupa antes de confirmar y el error en la fila si se ocupa un número secundario.
- Ajuste de revisión: 3 pruebas fallaron con la regla anterior. Pasaron 119 pruebas en Docker/SQLite (importación, períodos y API), más 6 comprobaciones focalizadas independientes. No se consultaron datos históricos reales ni se repitió el navegador ni la suite MySQL para este ajuste.

## Riesgos y rollback

- Riesgo: si en producción hay lotes sin mes y año de pago legibles, quedan sin período y no participan en el conteo de ausencias. Lo mismo pasa con un lote pendiente cuyo archivo no trae el período: al confirmarlo se rechaza.
- Rollback: revertir el PR y la migración `importarexpediente.0019`. Si mientras tanto se cerraron períodos, los estados que aplicó ese cierre quedan como están.

- Concurrencia de la reversión: el caso MySQL de CI no llegaba a la actualización porque su lote de prueba no tenía período. La prueba ahora usa un período válido y comprueba que la reversión se completa sin alterar el mes de ejecución escrito en paralelo. Pasó en una base descartable MySQL 8.4.13.
