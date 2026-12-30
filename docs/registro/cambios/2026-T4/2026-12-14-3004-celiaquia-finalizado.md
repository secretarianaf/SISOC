# Cambio: finalización y reapertura de Celiaquía (#3004)

## Alcance

Se incorpora **Finalizado** como estado posterior a **Cruce finalizado**. La finalización no borra resultados, cupos ni legajos.

## Comportamiento

- Coordinación o un técnico con asignación activa pueden finalizar desde Cruce finalizado. Solo Coordinación puede reabrir, indicando un motivo no vacío que queda en el historial.
- Mientras esté finalizado no se reprocesa el cruce, tampoco como Coordinación. Reabrir devuelve el expediente a Cruce finalizado. La lectura y las descargas autorizadas siguen disponibles.
- En el detalle v2, Coordinación y Equipo técnico pueden iniciar la finalización desde Cruce finalizado, con confirmación. Solo Coordinación ve Reabrir; el motivo es obligatorio y se envía al endpoint para que quede en el historial. En Finalizado se conserva la descarga de la nómina de aprobados y no se muestra Subir Excel de cruce.
- La guarda bloquea las escrituras de los demás roles, sin conceder permisos nuevos a Coordinación. Las transiciones y las escrituras protegidas se serializan sobre la fila del expediente.
- El nuevo estado se carga por migración; no se modifican estados históricos. El detalle web canónico, su versión Django y el detalle v2 permiten finalizar y reabrir.

## Verificación

Validación focalizada en Docker con SQLite y Vitest, incluyendo historial, permisos, borrado idempotente y el recorrido Django sin React. Quedan pendientes la prueba de bloqueo en MySQL y la validación visual.

La verificación independiente cubrió 18 mutaciones nativas denegadas, el
alcance del técnico, las descargas SINTYS y la guarda del cruce aunque el
objeto en memoria sea anterior al cierre. Se incorporaron las 24 pruebas
con comprobación de datos de negocio independiente del motor de base.
