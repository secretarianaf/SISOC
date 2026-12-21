# Domicilio del comedor de solo lectura para el territorial (#3052, REQ-03)

## Pedido

El informe de pruebas de Alimentar Comunidad en HML (03/12/2026), REQ-03
(ticket #003778): el territorial debe ver el domicilio del espacio en los
formularios de Gestionar, pero no cambiarlo.

Hasta ahora la Visita Inicial mostraba el domicilio precargado y, al finalizar,
el bloque `comedor` de `PATCH /api/relevamiento` lo aplicaba sobre el legajo
(`RelevamientoService.update_comedor`). Desde #2643 era el único formulario que
lo actualizaba. La API territorial del comedor (`PATCH
/api/territorial/comedores/<id>/`) también aceptaba cambios de domicilio.

## Decisión

El domicilio se corrige desde SISOC. Las API keys de integración no cambian.

- `PATCH /api/relevamiento` con token de usuario descarta el domicilio del
  bloque `comedor` (provincia, municipio, localidad, calle, número, entre
  calles, barrio, código postal, partido, manzana, piso, departamento y lote) y
  aplica el resto, por ejemplo `comienzo`. No se rechaza porque las versiones
  anteriores de la app lo mandan en cada envío.
- `PATCH /api/territorial/comedores/<id>/` responde 400 si trae alguno de esos
  campos. La app no usa esta edición. El alta (`POST`) conserva el domicilio
  editable.
- La lista de campos vive en `comedores/services/domicilio_comedor.py`.

En Gestionar (`secretarianaf/Gestionar`, 1.1.79) los campos de Domicilio de la
Visita Inicial, del seguimiento (1.2), del Acta complementaria (1.2) y de los
formularios PNUD quedan de solo lectura.

## Trade-off

Un domicilio vacío o mal cargado en SISOC ya no se completa en la visita: hay
que corregirlo en SISOC antes o después. El test anterior que permitía al
territorial cambiar municipio y localidad
(`test_territorial_patch_no_cambia_la_geografia_del_comedor`) ahora afirma lo
contrario.

## Tests

`src/backends/comedores/tests/test_domicilio_solo_lectura_3052.py`.
