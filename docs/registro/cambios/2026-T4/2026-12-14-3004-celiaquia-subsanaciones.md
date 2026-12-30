# Cambio: subsanaciones técnica y RENAPER independientes (#3004)

## Comportamiento

El detalle canónico y el detalle Django muestran cada pedido en su propia tarjeta. La técnica agrupa observaciones, archivos y confirmación para ese pedido; RENAPER presenta su motivo, comentario y adjunto por separado. El pedido técnico aparece una sola vez y, al confirmarse, pasa al historial sin perder sus observaciones ni archivos.

El detalle REST v2 de legajo también proyecta por separado el motivo técnico vigente y el motivo, comentario y archivo RENAPER; esas propiedades no se agregan a la respuesta de bandeja. La provincia responde RENAPER mediante una acción multipart autenticada y limitada por el mismo guard territorial que usa la vista nativa. Comentario requerido; archivo opcional. Si el expediente conserva una subsanación técnica activa, responder RENAPER no la cierra ni cambia su revisión. Mientras RENAPER siga pendiente se permite corregir la respuesta existente; el archivo previo se conserva si no se adjunta otro y se reemplaza al adjuntar uno nuevo. No se incorporan rondas históricas RENAPER ni cambia su retención.

Para Nación, la sección técnica de v2 usa el motivo del pedido técnico activo aunque RENAPER haya escrito después. No copia el motivo de identidad al historial técnico ni crea un pedido técnico a partir de una solicitud que es solo RENAPER.

La Provincia puede completar ambos pedidos en cualquier orden. El legajo sigue pendiente mientras alguno requiera respuesta; RENAPER no confirma los archivos técnicos, y la confirmación técnica —individual, masiva o mediante API— no responde RENAPER. Un pedido técnico confirmado no se reactiva al contestar RENAPER.

## Datos y compatibilidad

El motivo RENAPER usa un campo separado para solicitudes nuevas; la migración no reescribe pedidos, comentarios ni evidencia anterior. Para los registros viejos se muestra el motivo compartido solo cuando se puede atribuir al pedido RENAPER sin sustituir una solicitud técnica. No se reconstruyen ciclos RENAPER que el sistema anterior no almacenaba por separado.

## Verificación

Se probó por HTTP el flujo en ambos órdenes, las tres modalidades de confirmación técnica, la evidencia preservada y el historial. El test React verifica que las acciones pertenezcan a la tarjeta correspondiente. El recorrido en Orca verificó tarjetas y respuesta provincial. Las pruebas React de Nación cubren el pedido mixto y el caso de solo RENAPER.
