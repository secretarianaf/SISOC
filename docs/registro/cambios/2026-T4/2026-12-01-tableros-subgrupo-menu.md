# Cambio: submenú dentro de un grupo del menú "Tableros"

## Alcance

El menú "Tableros" agrupa las fichas por `grupo_menu` en un solo nivel. El
programa de personas en situación de calle tiene dos convocatorias: la 1ra se
sigue con 22 tableros de Power BI y la 2da con una pantalla de SISOC
(`/datacalle/tablero/`). Para separarlas hace falta un nivel más:

```
Tableros
 └─ DataCalle
     ├─ 1ra convocatoria
     │   ├─ DataCalle
     │   ├─ DataCalle - Chaco
     │   └─ …
     └─ 2da convocatoria
```

- `dashboard.Tablero.subgrupo_menu` (nuevo, opcional, vacío por defecto): el
  submenú dentro del grupo. Vacío = la ficha cuelga directo del grupo, como hoy.
- Migración `dashboard/0010_tablero_subgrupo_menu`: agrega la columna y pone
  "1ra convocatoria" en las 22 fichas de Power BI de DataCalle (por slug, solo
  las del grupo "DataCalle" sin subgrupo: no pisa ediciones manuales, como la
  `0003`). El catálogo (`catalogo/tableros.json`) lleva el mismo valor para
  entornos nuevos.
- `dashboard_tags.tableros_para_sidebar`: arma el subgrupo dentro del grupo,
  anclado a su primer tablero (como el grupo).
- `kernel/templates/includes/sidebar/opciones.html`: dibuja el subgrupo con el
  marcado de tercer nivel del menú ("Admisión - Comedores"). El menú React ya
  lo soportaba (`web_navigation._dashboard_item` es recursivo y el marco tiene
  tercer nivel desde #2785).
- Admin de tableros: campo "Subgrupo menu"; exige grupo de menú.

## Comportamiento

- Subgrupo con un solo tablero visible: el tablero aparece directo, sin
  escalón (igual que hoy con un grupo de un solo tablero).
- Grupo cuyo único contenido visible es un subgrupo: sus tableros cuelgan
  directo del grupo. Por ejemplo, un usuario provincial que solo ve su Power BI
  sigue viendo "DataCalle › DataCalle - Chaco".
- Subgrupo sin grupo: la ficha queda suelta (el admin no deja guardarlo así).
- Activo: el subgrupo y el grupo se abren si el tablero actual está adentro.

No cambia permisos ni quién ve cada ficha.

## Verificación

- `pytest src/backends/sisoc_core/dashboard/ src/backends/sisoc_core/tests/test_web_navigation.py`:
  237 pasan. Nuevos: subgrupos dentro del grupo, activo, colapso de subgrupo
  de un tablero, grupo con un solo subgrupo, subgrupo sin grupo, formulario del
  admin, migración (no pisa ediciones) y paridad React / template con el
  tercer nivel.
- `black`, `pylint` (10/10), `djlint`, `makemigrations --check` sin cambios.
- Verificación visual en el entorno local.
