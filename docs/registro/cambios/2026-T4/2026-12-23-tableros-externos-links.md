# Cambio: los links de tableros externos dejan de volver atrás en cada despliegue

## Alcance

Datos reportó que los links corregidos en la base volvían a los anteriores. `load_fixtures` ejecuta la sincronización del catálogo de tableros, que iguala `url` y `ruta_interna` de cada ficha con `src/backends/sisoc_core/dashboard/catalogo/tableros.json`. Se quitaron de ese archivo las 31 fichas externas (30 con link de Power BI y una sin link). Queda la ficha interna de DataCalle 2da convocatoria.

## Comportamiento

- La sincronización no toca los tableros ausentes del archivo: conservan el link, el estado y los permisos que tengan en la base.
- No se borra ni se desactiva ningún tablero. Los que estén en desuso se desactivan desde la administración.
- Los tableros internos siguen tomando su ruta del código.
- Los links externos se cambian solo en la base, en cada ambiente.

## Decisión

Reemplaza, para tableros externos, el criterio de [2912-catalogo-tableros](2026-11-26-2912-catalogo-tableros.md), que dejaba la URL a cargo del código. Un test impide volver a cargar links externos en el archivo.

## Verificación

Tests de `src/backends/sisoc_core/dashboard/test_catalogo_sync.py`: un link cargado por Datos sobrevive a la sincronización con el catálogo real. No se consultó la base de producción.

## Limitaciones

- El cambio no recupera los links ya pisados: hay que cargarlos una vez más.
- Una base vacía ya no recibe los tableros externos.
- Desplegar una versión anterior a este cambio vuelve a pisar los links. QA y HML quedan expuestos hasta recibirlo.
