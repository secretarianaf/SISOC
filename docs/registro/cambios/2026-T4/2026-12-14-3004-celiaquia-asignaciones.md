# Celiaquía: varios técnicos por expediente (#3004)

Coordinación puede agregar más de un técnico al expediente sin sustituir a quienes
ya están asignados. Puede quitar a una persona por vez, siempre que quede otra.

## Comportamiento

- El alta sigue habilitada en **Recepcionado** y **Asignado**. La primera
  asignación cambia el estado a **Asignado**; sumar, reactivar o quitar a alguien
  no devuelve el expediente a una etapa anterior.
- La baja desactiva una relación y la conserva como antecedente. La asignación
  inactiva no concede acceso al expediente ni acciones reservadas al equipo.
- Django y la API comparten la misma regla. Ambas escrituras toman un bloqueo
  sobre el expediente antes de consultar o modificar el equipo; dos quitas
  simultáneas no deben poder dejarlo vacío.
- `POST /api/celiaquia/expedientes/{id}/desasignar-tecnico/` exige
  `{"tecnico_id": 123}`. Un pedido sin identificador o que pretende quitar a la
  última persona devuelve HTTP 400 y no cambia el equipo.

## Verificación

Se cubren altas en ambos puntos de entrada, baja individual, rechazo de la
última baja, reactivación, pérdida de acceso por asignación inactiva y la acción
de quitar del detalle React. Las pruebas SQLite comprueban el resultado
funcional, no el comportamiento concurrente del bloqueo en MySQL.

Sobre la rama integrada con el alta de expedientes se ejecutaron 31 pruebas
Django focalizadas, 49 pruebas Vitest y el chequeo TypeScript. No se verificó
todavía el recorrido de roles en el navegador.
