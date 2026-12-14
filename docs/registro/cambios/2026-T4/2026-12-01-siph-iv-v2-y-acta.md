# Seguimiento SIPH v2 y Acta de Seguimiento SIPH

Continuación de #2651. El área entregó una nueva versión del "IV-Formulario
Seguimiento de SIPH" y un formulario nuevo, el "ACTA de Seguimiento de SIPH",
ambos de Línea Tradicional y Módulos Secos. SISOC los guarda, los muestra y los
exporta a PDF; la app territorial (Gestionar) los carga.

## Decisiones

- **El SIPH queda versionado.** `formulario="siph"` sigue siendo el IV, y la app
  nueva guarda `datos.version_formulario = 2` en todo SIPH que envía. Los
  registros anteriores (sin versión) son la versión 1 y se siguen mostrando y
  descargando igual que antes. Un único helper,
  `pnud_formularios.clave_definicion(formulario, datos)`, elige la definición:
  `siph` con versión 2 o sin respuestas todavía (asignado desde SISOC y sin
  cargar) es `siph`; `siph` con respuestas y sin versión es `siph_v1`; el resto
  de los formularios usa su propio código. Se usa en el detalle del backoffice
  (`respuestas_por_seccion`, `titulos`), en la validación de la API territorial
  (`campos_tabla`, `opciones_exclusivas`) y en el PDF (plantilla y contexto).
- **La definición vieja se congela aparte.** `data/pnud_formularios_legado.json`
  (clave `siph_v1`) la une `definiciones()` a las vigentes: `pnud_formularios.json`
  lo regenera la app y pisaría la v1. `version_formulario` no aparece en
  "Otros datos" del detalle.
- **El Acta es un formulario más de `SeguimientoPnud`** (`acta_siph`), con el
  mismo flujo que el IV: se asigna desde SISOC (`alta_backoffice`, misma regla de
  "uno sin terminar por técnico y por formulario") y se carga desde la app en
  las dos líneas, n veces por comedor, con validación del coordinador. En
  Alimentar Comunidad devuelve 400, como el IV. `formulario` pasa de
  `max_length=8` a 16 (migración `0027`, solo `AlterField` y `choices`).
- **Precargas mantenidas** (decisión del usuario): actividades del comedor
  ("Nombre de la actividad" + "Otra"; el GET ya devuelve `actividades` para
  cualquier formulario PNUD), domicilio del legajo, código de proyecto / ID
  externo y los campos solo-mostrar del encabezado.
- **"Ninguna" no es excluyente** en el IV v2 ni en el Acta, y la tabla de
  actividad tiene **una sola fila** (campos planos `tipo_actividad`,
  `subtipo_actividad`, `dias_funcionamiento`, `horario_funcionamiento` y, en el
  Acta, `personas_observadas`), porque la especificación del área lo pide así.
  En la v1 "Ninguna" sigue siendo exclusiva y la tabla sigue siendo
  `actividades[]`.
- **Obligatoriedad:** el único campo obligatorio es `fecha_hora`, porque SISOC
  fecha el seguimiento con él. La firma nunca es obligatoria. No hay saltos por
  "Cerrado" ni formulario de excepción en ninguno de los dos.
- **Textos literales** del área, incluidas sus particularidades ("2.1.Nombre",
  "3.5.¿Qué", las dos preguntas "3.2." del Acta con claves distintas:
  `mejoras_percibidas` y `dificultades_surgidas`).

## PDF

`pdf_siph` elige la plantilla por clave: `siph_v1` usa `seguimiento_siph.docx` y
su contexto, sin cambios; `siph` v2 usa `seguimiento_siph_v2.docx`; `acta_siph`
usa `acta_seguimiento_siph.docx`. Las dos nuevas las genera
`relevamientos/scripts/armar_plantillas_siph_2026.py` (python-docx) desde las
medidas de las especificaciones: A4, márgenes, Calibri 11, anchos de columna en
cm, tablas de borde negro, casillas □/☒, renglones punteados como tabulaciones
con guía de puntos y el encabezado `data/encabezado-institucional.png` sin
recortar (en el encabezado de la primera página). Los .docx generados se
versionan junto al script. Los tres endpoints (`seguimiento_pnud_pdf`,
`/seguimientos-pnud/<id>/pdf/` territorial) aceptan `siph` y `acta_siph`; el
resto de los formularios sigue respondiendo 404. El archivo se llama
`seguimiento-siph-<id>.pdf` o `acta-seguimiento-siph-<id>.pdf`.

## `pnud_formularios.json`

Se reemplaza la entrada `siph` por el IV v2 y se agrega `acta_siph`, escritas a
mano con el formato del generador de la app; las de los otros cinco formularios
no cambian. Al regenerar desde la app hay que reconciliar diferencias y no
tocar `pnud_formularios_legado.json`.

## Tests

`tests/test_siph_iv_v2_y_acta.py`: choices y flujo del Acta (alta en ambas
líneas, 400 en Alimentar, asignación desde SISOC, segunda tras terminar la
anterior, corrección desde la app), versionado (v1, v2 y sin datos), "Ninguna"
combinable en v2 y exclusiva en v1, detalle y PDF de la v1 sin cambios, detalle
v2 y Acta con etiquetas literales y sin colisión de las dos "3.2.", PDF de v2 y
del Acta (SISOC y app), firma como imagen y 404 en otros formularios.
