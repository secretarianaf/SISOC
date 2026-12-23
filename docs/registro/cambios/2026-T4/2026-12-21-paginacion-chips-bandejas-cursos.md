# Paginación y ajustes visuales de las bandejas de cursos

## Alcance

Constructor de cursos y Cursos para aprobar, con los componentes compartidos `StateChip` y `DataTable` del design system.

## Comportamiento

- Los chips tienen 12 px de margen interior horizontal y 6 px de separación entre el punto y el texto.
- El hover de la fila cubre también las acciones fijas, mediante una capa sobre la superficie de la celda.
- Las dos bandejas muestran el rango de filas, el total y la página actual sobre el total de páginas. Se puede seleccionar 10, 25, 50 o 100 filas. Cambiar este valor o los filtros vuelve a la primera página.
- Se reutiliza la paginación existente del backend mediante `page_size` y `page`, sin modificaciones al contrato de FCH.

## Verificación

Las pruebas de React cubren los espacios del chip y el cambio de página y tamaño de página en ambas bandejas. Pasaron las 34 pruebas ejecutadas de `StateChip`, `DataTable` y el flujo de cursos, además de los chequeos de TypeScript, ESLint y referencias de documentación.
