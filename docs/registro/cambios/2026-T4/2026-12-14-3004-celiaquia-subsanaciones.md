# Cambio: subsanaciones técnica y RENAPER independientes (#3004)

## Comportamiento

El detalle canónico y el detalle Django muestran cada pedido en su propia tarjeta. La técnica agrupa observaciones, archivos y confirmación para ese pedido; RENAPER presenta su motivo, comentario y adjunto por separado. El pedido técnico aparece una sola vez y, al confirmarse, pasa al historial sin perder sus observaciones ni archivos.

La Provincia puede completar ambos pedidos en cualquier orden. El legajo sigue pendiente mientras alguno requiera respuesta; RENAPER no confirma los archivos técnicos, y la confirmación técnica —individual, masiva o mediante API— no responde RENAPER. Un pedido técnico confirmado no se reactiva al contestar RENAPER.

## Datos y compatibilidad

El motivo RENAPER usa un campo separado para solicitudes nuevas; la migración no reescribe pedidos, comentarios ni evidencia anterior. Para los registros viejos se muestra el motivo compartido solo cuando se puede atribuir al pedido RENAPER sin sustituir una solicitud técnica. No se reconstruyen ciclos RENAPER que el sistema anterior no almacenaba por separado.

## Verificación

Se probó por HTTP el flujo en ambos órdenes, las tres modalidades de confirmación técnica, la evidencia preservada y el historial. El test React verifica que las acciones pertenezcan a la tarjeta correspondiente. Falta el recorrido visual en Orca.
