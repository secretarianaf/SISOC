# Cambio: la ficha de nómina CDI conserva el resultado de la validación RENAPER del alta (#3033)

## Alcance

Al dar de alta una ficha de la nómina CDI desde la interfaz, el intento de
validación RENAPER que ya ocurría al guardar ahora se registra y la ficha lo
muestra. No cambia el script de reproceso (`validar_renaper_nominas_cdi`).

- Modelo nuevo `ValidacionRenaperNomina` (`centrodeinfancia`, migración
  `0062_validacion_renaper_nomina`): resultado, campos que no coincidieron o
  faltaron (`nombre`, `apellido`, `fecha_nacimiento`), un código corto de error
  técnico, usuario y fecha. No guarda valores de RENAPER (nombres, fechas ni
  respuesta cruda).
- Servicio `centrodeinfancia/services_renaper_intentos.py`: clasifica el intento
  y lo registra. La vista solo lo llama (`NominaCentroInfanciaCreateView`).
- `ciudadanos.services_renaper_validacion.campos_identidad_discrepantes`
  compara campo por campo; `identidad_coincide` ahora usa esa misma función.
- `ciudadanos.api` propaga `error_type` (`_consultar_por_dni`,
  `consultar_ciudadano_renaper`) y marca `datos_incompletos` cuando RENAPER no
  informa nombre, apellido o fecha. Se agregaron claves; las anteriores no
  cambian (salvo que `_consultar_por_dni` ahora también devuelve `error_type`).

## Comportamiento

Resultados: `validado`, `discrepancia`, `sin_coincidencia`, `fallecido`
(fallecimiento informado) y `error_tecnico`.

- Solo hay intento cuando la precarga RENAPER dejó valores firmados para ese
  DNI y el ciudadano no existe localmente. Sin intento no se registra nada.
- El intento se guarda en la misma transacción que la nómina; si la nómina se
  rechaza, no queda nada.
- El ciudadano se crea igual que antes: solo `validado` marca origen RENAPER;
  en los demás resultados queda `origen_dato=manual` con los datos tipeados. La
  identidad local nunca se sobrescribe.
- La ficha (vista nativa y API web v2) muestra un bloque "Validación RENAPER" con
  fecha, resultado y, en discrepancia, qué campos "no coincide" o "falta". Sin
  intentos: "Sin intentos registrados". Usa los mismos guardas de acceso de la
  ficha; no hay endpoint nuevo ni cambio de esquema del front.

## Verificación

- `tests/test_nomina_renaper_validacion.py` (cada resultado, casos sin intento,
  nómina rechazada, ficha nativa y v2 sin valores de RENAPER),
  `tests/test_web_nomina_destinatario.py` (orden de secciones),
  `kernel/tests/test_ciudadanos_renaper_validacion.py` (comparador por campo) y
  `kernel/tests/test_ciudadanos_renaper_api_unit.py` (`error_type`).
- `makemigrations --check`, black, pylint y djlint sobre lo tocado.

## Limitaciones

- Solo las altas nuevas con precarga RENAPER registran intentos. Las nóminas
  existentes quedan sin intentos hasta que alguien corra el script de reproceso,
  que no se modificó y no los registra.
- Un alta sin precarga RENAPER (carga manual) no genera intento.
