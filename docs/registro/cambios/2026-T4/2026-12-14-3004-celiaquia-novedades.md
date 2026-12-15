# Novedades del expediente por usuario (#3004)

La bandeja muestra **Novedad** cuando hay una novedad pendiente para la persona
que inició sesión. Abrir el expediente confirma únicamente las novedades que
entregó ese detalle. El aviso de otro usuario no cambia y una novedad que llegue
después seguirá visible.

| Rol | Recibe novedades por |
| --- | --- |
| Coordinación | Envío de un expediente a Nación |
| Técnico | Nueva asignación propia o subsanación respondida en su expediente |
| Provincia | Solicitud de subsanación o finalización del expediente |

La asignación activa y el alcance territorial se validan antes de consultar o
confirmar las novedades. El registro de lectura es idempotente y no modifica el
expediente, incluso si está finalizado. No hay notificaciones fuera de la bandeja
ni se generan avisos retroactivos para expedientes existentes.

Verificación: abrir un expediente finalizado como dos usuarios de la misma
provincia. La lectura del primero no altera la del segundo. Volver a finalizarlo
después de reabrirlo produce una nueva novedad que una lectura anterior no apaga.
Verificar también que asignar de nuevo un técnico ya activo no duplica su aviso.
