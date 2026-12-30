# Cambio: fichas de Celiaquía (seguimiento) y Becas Progresar en todos los ambientes (#2912)

## Alcance

Los tableros internos "Celiaquía Seguimiento" y "Becas Progresar · Curso obligatorio" no estaban en el catálogo del repositorio: su ficha se cargaba a mano en cada ambiente. Donde faltaba, no aparecían en el menú ni en el selector de tableros de "Administración de tableros", y no se les podía dar acceso.

- **Catálogo:** se suman las dos fichas a `dashboard/catalogo/tableros.json`, sueltas en el menú (sin grupo). Celiaquía Seguimiento conserva la identidad que ya tiene en producción (`pk` 44, `celiaquia-seguimiento`); Becas Progresar es nueva (`pk` 291203, `becas-progresar-curso-obligatorio`).
- **Migración `0012_tableros_internos_celiaquia_progresar`:** crea cada ficha si no existe (la busca por slug y por ruta), le completa la ruta interna si la tiene vacía y crea su `ConfiguracionTableroInterno` activa. Si la configuración ya existe, no la toca. Una ficha existente conserva nombre, orden, activo y permisos. Si la clave de producción está ocupada por otro tablero, la ficha se crea con otra clave.

## Comportamiento

Con la política activa, los dos tableros se ven **solo por asignación** desde "Administración de tableros" (`alcance_efectivo`), como DataCalle. Son tableros nuevos para la administración: en producción Becas Progresar no tenía ficha ni usuarios con su permiso, y Celiaquía Seguimiento lo veían dos cuentas del equipo de Datos por grupo, que reciben su acceso desde la pantalla. Superusuarios y administradores siguen viendo todo.

## Verificación

`test_tableros_internos_catalogo.py`: la migración crea las fichas con la política activa, completa la ruta sin pisar lo cargado a mano, no vuelve a prender una política apagada, usa otra clave si la de producción está ocupada, las dos fichas aparecen en el selector y, con la política activa, solo las ve quien tiene asignación. Siguen pasando `test_catalogo_sync.py` (el catálogo del repositorio se carga dos veces) y `test_alcance_tableros_remotos.py`.

## Limitaciones

Si en algún ambiente el `pk` 44 es otro tablero, la sincronización del catálogo avisa el conflicto y no aplica cambios hasta revisarlo; la migración igual deja creada la ficha. No se usaron datos reales y no hubo publicación ni despliegue.
