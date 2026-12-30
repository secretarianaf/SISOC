# Cambio: buscadores en las audiencias de tableros (#2912)

## Alcance

Con muchas audiencias (una por provincia, por convocatoria y por tablero), la pantalla de Audiencias de "Administración de tableros" se volvió difícil de recorrer, y una audiencia grande tiene muchas filas de tableros y usuarios. Se suman tres buscadores, todos por GET y del lado del servidor:

- **Lista de audiencias** (`dashboard_audiencias_datos`, parámetro `q`): filtra por nombre de la audiencia o de un tablero que da. Se muestra cuando hay al menos una audiencia.
- **Detalle de una audiencia** (`dashboard_audiencia_detalle`):
  - "Buscar tablero" (`qt`): filtra la tabla "Tableros que da" por nombre del tablero, sin distinguir tildes ni mayúsculas.
  - "Buscar usuario" (`qp`): filtra la tabla "Usuarios" por usuario, nombre, apellido o email.
  - Cada buscador conserva el filtro del otro. El encabezado ("N usuarios · da acceso a M tableros") y los avisos de editar o quitar siguen usando los totales sin filtrar, y "Sumar tablero" sigue sabiendo qué tableros ya da la audiencia.
- Varias palabras se combinan con Y; el texto se corta en 100 caracteres y 5 palabras (`MAX_BUSQUEDA`, `MAX_PALABRAS`). Cada buscador tiene "Limpiar" y un mensaje propio cuando no hay coincidencias. La paginación respeta el filtro.

Archivos:

- `src/backends/sisoc_core/dashboard/services/administracion.py`: `resumen_audiencias(texto)` y `detalle_audiencia(audiencia, texto_tableros, texto_personas)`, que ahora devuelve también los totales; helpers `palabras_busqueda`, `sin_tildes` y `q_persona`.
- `src/backends/sisoc_core/dashboard/views_audiencias.py`: lee `q`, `qt` y `qp`.
- `src/backends/sisoc_core/dashboard/templates/dashboard_audiencias_datos.html` y `src/backends/sisoc_core/dashboard/templates/dashboard_audiencia_detalle.html`: formularios de búsqueda.
- `src/backends/sisoc_core/dashboard/static/custom/css/administracion_tableros.css`: clase `adm-buscador`, alineada con los márgenes del encabezado de la tarjeta.

No cambia permisos, modelos ni migraciones: las pantallas siguen siendo solo para el rol Equipo de Datos.

## Verificación

`src/backends/sisoc_core/dashboard/test_audiencias_buscador.py`: filtro por nombre de audiencia y por tablero que da, detalle filtrado sin tildes con totales intactos, filtro de usuarios, y las dos pantallas responden con búsqueda y muestran el mensaje sin coincidencias. Prueba visual local con datos inventados.

## Limitaciones

El filtro de tableros del detalle se hace en Python sobre los tableros de la audiencia (son pocos por audiencia). No se usaron datos reales y no hubo publicación ni despliegue.
