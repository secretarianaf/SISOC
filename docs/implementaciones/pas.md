# PAS: padrón, DDJJ e informes

## Alcance

La aplicación `pas` concentra el padrón de titulares, sus estados, avisos e
historial. Expone una fachada pública de datos sin devolver modelos o querysets
y conserva las operaciones de negocio en sus servicios.

La importación de declaraciones juradas usa tokens para evitar duplicados y
asociaciones cruzadas. Los informes son fotografías persistentes: una vez
generados no cambian aunque luego se modifique el padrón.

La importación del padrón admite CSV y Excel (`.xlsx`). La pantalla de
importación del Buscador PAS permite descargar una plantilla Excel con las
columnas obligatorias y opcionales en el orden mostrado. La columna
**Fecha de nacimiento** es opcional y admite `dd-mm-aaaa` o `dd/mm/aaaa`.
Si falta la columna o la celda está vacía, el titular se importa sin fecha.
Si se informa una fecha inválida, se indica el error de la fila.

El padrón admite género mediante `Genero`,
`ciudadano_genero` o `ciudadano_genero_cod`, con valores `M`, `F` o `X`.
También conserva Calle y Altura por separado y mantiene el domicilio compuesto
por compatibilidad. La primera pantalla pública de la DDJJ edita Calle y Número
como campos independientes. En pantallas móviles, los banners superior e
inferior permanecen fijos y el desplazamiento ocurre únicamente dentro del
contenido central del formulario.

La DDJJ pública sigue el flujo de cinco pasos del prototipo UX. Las respuestas
afirmativas sobre embarazo y menores de 18 años despliegan sus preguntas de
controles dentro de la misma pantalla; al responder negativamente, esos campos
se ocultan y dejan de enviarse. Los textos visibles y el resumen final respetan
la terminología del prototipo, incluyendo `Número`, `compra de divisas` y
`Menores de 18 años a cargo`. El resumen incluye todas las respuestas emitidas,
incluidas las condicionales que correspondan. La presentación se confirma sin
solicitar ni almacenar una firma con el nombre completo.

El enlace personal de la DDJJ contiene el UUID v4 de la invitación. La posesión
del enlace da acceso a la declaración de la persona asociada. Al regenerarlo,
se revocan las invitaciones vigentes anteriores. La invitación solo se consume
cuando se guarda la DDJJ completa. Abrir el formulario y corregir errores de
validación conserva la posibilidad de enviarla. Si se configuró una fecha de
vencimiento, también se verifica antes de guardar.

El formulario, sus datos y la consulta de municipios se sirven con
`Cache-Control: private, no-store` y `Referrer-Policy: same-origin` en ambas
versiones. Los registros de acceso que guarden la URL completa pueden contener
la credencial. El enlace y las exportaciones que lo incluyen requieren el mismo
cuidado que el token.

Al guardar una DDJJ válida en PAS, un **No** en los controles de salud de
embarazo, en el plan de vacunación o en la regularidad escolar produce un
resultado **MAL** cuando la pregunta principal del bloque se respondió **Sí**.
También produce **MAL** un **No** en gastos bajo el límite de un SMVM o en la
confirmación de que no se accedió al mercado de cambios para ahorro. La
confirmación de los datos de Mi Argentina queda fuera de la evaluación.

Si la DDJJ queda **OK**, la persona conserva su estado y sus avisos. Si queda
**MAL**, PAS registra el cambio de estado a **Suspendido** con el aviso
**No cumplió DDJJ** y conserva los avisos anteriores en el historial. La
excepción es un titular en **Baja**: si su invitación sigue vigente, PAS guarda
la DDJJ y consume la invitación sin modificar el estado ni sus avisos.

## Cruces, formación y liquidación

El retorno SINTyS (TXT, CSV o XLSX con
`ID|APELLIDO|NOMBRE|NDOC|CUIT_TXT|EVALUACION|MOTIVO`) genera alertas
pendientes solo para los titulares cuyo estado cambiaría. Cada alerta guarda
el estado y aviso propuestos; el operador la confirma o modifica el cambio y
la alerta queda confirmada. La baja automática por RENAPER solo procesa
alertas de origen RENAPER.

La exportación a SINTyS usa el formato de envío de titulares (41 columnas,
`COLUMNAS_ENVIO_SINTYS` en `services/cruces_service.py`) y la nómina de pago
BNA usa la estructura de salida de `services/estructura_salida.py`. La nómina se descarga con el
permiso `pas.download_nomina_pago` y solo cuando los puntos de control de
`services/liquidacion_service.py` están OK; la primera descarga cierra el
circuito del mes.

El excedente de puntos FCH de cada ciclo de 90 días se persiste en
`PasPeriodoFormacion` y se suma al ciclo siguiente. El bloqueo de pago por
formación se activa con `FORMACION_INTEGRADA` en
`services/formacion_service.py` cuando exista la fuente FCH. Detalle en
`docs/registro/cambios/2026-T4/2026-11-25-pas-sintys-liquidacion.md`.

## Informes reproducibles

`PasInforme` almacena los filtros, el modo y las filas serializadas de cada
consulta. El operador puede listar, previsualizar, consultar el detalle y
descargar el mismo resultado más tarde.

- La previsualización cuenta el universo completo, pero limita la
  serialización a 50 filas.
- Los filtros históricos distinguen el padrón vigente de los cambios de
  estado; no deben mezclarse ambos modos al interpretar un resultado.
- La exportación reutiliza la política central CSV UTF-8 con BOM y neutraliza
  prefijos de fórmula antes de entregar el archivo.
- Las descargas requieren el permiso transversal de exportación CSV, además
  de los permisos Django de consulta del padrón y del informe.

## Privacidad, permisos y rollback

Los informes pueden contener datos personales e históricos. La lectura del
padrón, la creación de informes y la descarga se autorizan por separado; no se
debe otorgar exportación por el solo hecho de permitir una consulta.

La migración `pas.0003_pasinforme` es aditiva. Revertirla elimina los informes
persistidos, por lo que los resultados que deban conservarse deben exportarse o
respaldarse antes del rollback.

La migración de datos `pas.0008_remove_ddjj_firma_respuestas` elimina de forma
irreversible la antigua clave `firma_nombre_completo` de las respuestas JSON de
DDJJ ya presentadas. Si ese dato histórico debiera conservarse fuera de PAS,
debe respaldarse antes de aplicar la migración.

## Puntos de entrada

- Modelos y servicios: `src/backends/pas/pas/models.py`, `src/backends/pas/pas/services/informe_service.py`.
- Formularios, vistas y rutas: `src/backends/pas/pas/forms.py`, `src/backends/pas/pas/views.py`, `src/backends/pas/pas/urls.py`.
- Contrato de datos entre dominios: `src/backends/pas/pas/api.py`.
- Contexto histórico: `docs/registro/cambios/2026-T3/2026-09-01-nucleo-pas.md` y
  `docs/registro/cambios/2026-T3/2026-09-01-informes-pas.md`.
