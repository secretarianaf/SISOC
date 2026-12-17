# Cambio: la identidad reservada deja de verse en Datos del Convenio (#2917)

## Alcance

Legajo de los comedores de `Abordaje Comunitario - Línea Secos` y
`Abordaje Comunitario - Línea Tradicional`, en las pantallas Django y React.

## Comportamiento

- El cuadro "Datos del Convenio" del legajo ya no muestra la "Cantidad de personas con identidad
  reservada". El formulario de edición ya no la tenía desde
  `2026-12-16-2917-identidad-reservada-en-nomina.md`.
- El dato se ve y se edita en la pantalla de nómina. La tarjeta "Nómina" del legajo conserva su
  contador "Personas con identidad reservada", solo de lectura.
- No cambian los valores guardados, el cupo, los asistentes ni los permisos. No hay migración.
- El admin de Django conserva el campo.

## Implementación

- `src/backends/comedores/comedores/templates/comedor/_datos_convenio_legajo.html`: se quita el dato.
- `src/backends/comedores/comedores/web_api_comedor_ficha_tablero.py`: se quita la fila que recibe la
  ficha React, que dibuja las filas que manda la API.

## Verificación

- Tests: `src/backends/comedores/tests/test_issue_2917_identidad_reservada.py` y
  `src/backends/comedores/comedores/tests/test_web_comedor_ficha_relaciones.py`.
  193 tests de comedores relacionados pasan en SQLite. No se corrió la suite completa.
