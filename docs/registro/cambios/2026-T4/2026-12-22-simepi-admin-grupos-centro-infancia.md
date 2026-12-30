# 2026-12-22 - Usuarios: SIMEPI Administrador administra usuarios de CDI con grupos "Centro de Infancia *"

## Contexto
- En producción, usuarios con "SIMEPI - Administrador" no podían editar ni desactivar algunos
  usuarios de CDI (por ejemplo, con "Centro de Infancia Total" o "Centro de Infancia Crear").
- Causa: desde el cambio del 2026-10-08 (`2026-10-08-cdi-usuarios-simepi-admin.md`), un usuario
  entra en el alcance del administrador solo si **todos** sus grupos son delegables por él. Los
  grupos de permisos "Centro de Infancia *" no estaban en esa lista, así que esos usuarios
  quedaban fuera del listado y la edición y la baja daban 404.

## Decisiones
- Los grupos de permisos "Centro de Infancia *" se consideran grupos de CDI: SIMEPI Administrador
  los delega, igual que los roles CDI y SIMEPI (salvo Administrador).
- Consecuencia aceptada: SIMEPI Administrador también puede asignar o quitar esos grupos al crear
  o editar usuarios.
- Un usuario que combina grupos de CDI con grupos de otros programas sigue quedando fuera.

## Cambios aplicados
- `kernel/core/constants.py`: nueva tupla `UserGroups.CENTRO_DE_INFANCIA_PERMISOS` (los 17
  grupos "Centro de Infancia *") y se suma a `GROUP_DELEGATION` de SIMEPI Administrador.
- `cdi/tests/test_usuarios_simepi_admin.py`: el administrador lista, edita y desactiva usuarios
  Referente o Trabajador con grupos "Centro de Infancia *"; sigue sin poder desactivar a un
  usuario con grupos de otro programa.

## Riesgos y rollback
- Sin migraciones ni cambios de datos.
- Rollback: revertir el commit.
