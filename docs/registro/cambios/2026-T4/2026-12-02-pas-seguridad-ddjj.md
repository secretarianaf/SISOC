# Protección del enlace personal de DDJJ PAS

## Alcance

El formulario nativo, la entrada React y las consultas asociadas protegen
las respuestas del enlace mediante cabeceras de caché privada y sin
almacenamiento. La política de referencia conserva el origen interno necesario
para la validación CSRF en HTTPS y evita enviar el enlace a otros orígenes.

## Comportamiento

La presentación bloquea primero a la persona y luego a la invitación, en el
mismo orden que la regeneración, y vuelve a comprobar su disponibilidad antes
de guardar. Ambas versiones usan el mismo token y consumen la misma invitación
después de guardar la declaración completa. Los enlaces emitidos siguen siendo
compatibles.

El [contrato de PAS](../../../implementaciones/pas.md) documenta las
condiciones de uso. La [decisión sobre la credencial](../../decisiones/2026-12-02-pas-credencial-ddjj.md)
recoge los antecedentes de SISOC.

## Verificación

Las pruebas cubren el formulario nativo, la entrada React, la consulta de
datos, el envío y el rechazo del enlace consumido desde ambas versiones.
En Docker pasaron las 45 pruebas de `test_ddjj.py` y `test_web_ddjj.py`.
Black y la verificación de rutas de documentación también pasaron.
