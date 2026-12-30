# Actor de auditoría al presentar una rendición desde la PWA (#3053)

## Alcance

El endpoint de presentación atribuye los cambios al usuario autenticado por la API móvil. El middleware limpia el contexto adicional de auditoría al entrar y salir de cada request, incluso si ocurre una excepción.

El bloqueo de doble presentación se trabaja en el PR #3050. El incidente histórico de la rendición 2263 no requiere una modificación de datos según el issue.

## Verificación

La prueba del endpoint presenta con una sesión web y un token de otro usuario. La entrada de auditoría de la rendición debe registrar al titular del token. Las pruebas de middleware cubren la limpieza al finalizar el request y al fallar la vista.
