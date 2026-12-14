# Cambio: administración de tableros, primer acceso desde el catálogo, fondo y "usuarios" (#2912)

## Alcance

Tercer cambio chico sobre "Administración de tableros" (rol "Equipo de Datos"):

- **"Nadie" lleva a la ficha del tablero:** en el catálogo, los tableros sin accesos mostraban "Nadie" como texto. Ahora es un enlace a la ficha del tablero, igual que "N usuarios", para dar el primer acceso desde ahí.
- **Fondo de página fijo:** las pantallas de la administración usan siempre de fondo el azul secundario de SISOC (`#3e5a7e`, `--poncho-azul-secundario`), con cualquier tema. La regla está en `custom/css/administracion_tableros.css`, que se carga solo en estas pantallas.
- **"Usuarios" en lugar de "personas":** todo el texto visible (títulos, menú, encabezados de tabla, botones, contadores, paginación, mensajes y guía) dice "usuario/usuarios". No cambian rutas, nombres de variables ni de campos.

## Comportamiento

No cambia quién ve qué ni cómo se dan los accesos: `alcance_efectivo`, las políticas, los permisos y las rutas quedan igual. No hay migraciones ni rutas nuevas.

## Verificación

`test_administracion_lectura.py` verifica que "Nadie" sea un enlace a la ficha del tablero. Se ajustaron los textos esperados en `test_accesos_tablero.py`, `test_asignacion_masiva.py`, `test_asignaciones_datos.py` y `test_pegado_listas.py`.

Se corrieron las pruebas de `dashboard` con `DJANGO_DEBUG=False`, además de black, pylint y djlint. Se revisó en el navegador con datos de prueba.

## Limitaciones

No se usaron datos reales y no hubo publicación ni despliegue.
