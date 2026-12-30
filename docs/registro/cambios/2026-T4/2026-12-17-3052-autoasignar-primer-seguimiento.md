# Autoasignación del primer seguimiento desde la app (#3052, REQ-02)

## Pedido

El informe de pruebas de Alimentar Comunidad en HML (03/12/2026), REQ-02
(punto 3.3): el territorial no podía autoasignarse el Primer Seguimiento. La
app mostraba «Primer seguimiento no asignado» y había que esperar a que SISOC
lo asignara. Se pidió que los usuarios habilitados puedan autoasignarse el
primero y los posteriores, según las reglas de negocio.

## Decisión

`POST /api/territorial/comedores/<id>/seguimientos/` acepta `tipo=primer`, con
las mismas reglas que los posteriores, virtuales y actas de excepción:

- solo en comedores de las provincias del territorial (fuera de su zona, 404);
- necesita un relevamiento del comedor del que colgar el ciclo (si no, 409);
- `client_uuid` idempotente; queda con `origen=app` y
  `asignado_desde_sisoc=False` («Autoactivado» en la app).

Además sigue la regla del alta del backoffice
(`PrimerSeguimientoService.create_instancia`): un solo primer seguimiento por
relevamiento, siempre con `numero_orden=1`. Si el ciclo ya tiene el nº1, la
API responde 409 y no crea otro.

En Gestionar (`secretarianaf/Gestionar`, 1.1.81), cuando el espacio no tiene
primer seguimiento asignado, la app ofrece autoasignárselo en lugar del aviso.

## Trade-off

Ya no hace falta que SISOC asigne el primer seguimiento; el coordinador lo
sigue validando igual. Si en un ciclo se autoactivó antes un posterior y
ocupó el nº1, el primer seguimiento de ese ciclo tampoco se puede crear desde
el backoffice: se informa con el 409.

## Tests

`src/backends/comedores/tests/test_autoasignar_primer_seguimiento_3052.py`. El
test `test_crear_seguimiento_rechaza_tipo_primer` se reemplazó por
`test_crear_seguimiento_rechaza_tipo_desconocido`.
