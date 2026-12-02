# Cambio: la Papelera vuelve a mostrar y restaurar borrados de todos los backends (#2864)

## Alcance

Desde la modularización, cada proceso desplegado instala solo sus apps
(`src/backends/config/backends.json`). La Papelera corre en el core, que solo tiene los
modelos del kernel: los borrados de los verticales no aparecían ni se podían restaurar
(el hotfix del 2026-11-03 evitó el error 500, pero dejó esa limitación).

Se implementó la segunda opción del issue: cada backend responde por sus borrados y el
core los agrega.

- `src/backends/kernel/core/soft_delete/registry.py`: los modelos con borrado lógico se
  descubren entre los instalados (como `iter_soft_delete_models_with_operational_updates`).
  Se elimina la lista fija `SOFT_DELETE_MODEL_KEYS`, que había quedado sin los módulos
  nuevos. `iter_modelos_propios()` da los que un backend aporta: solo los de sus apps.
- `src/backends/kernel/core/papelera_interna.py`: contrato interno `/interno/papelera/`
  (listado, vista previa y restauración en JSON), montado en todos los backends desde
  `src/backends/config/backend_urls.py`. No tiene prefijo en el proxy público.
- `src/backends/kernel/core/soft_delete/remoto.py`: el core consulta a los backends de
  `SISOC_BACKENDS` con `pedir_json_interno`, en paralelo.
- `src/backends/kernel/core/trash_views.py` y `web_api_papelera.py`: el listado, la vista
  previa y la restauración (HTML y API web de React) usan el modelo local o el backend
  dueño según corresponda. Las plantillas reciben filas ya resueltas, no instancias.
- `src/backends/kernel/core/internal_services.py`: `pedir_json_interno` acepta
  `csrf_token` y `timeout`.

Se hizo como los contratos internos existentes (`centrodeinfancia.selector_tableros`,
`comedores.dashboard_metrics`).

## Comportamiento

- `/papelera/` lista los borrados de todos los backends, con los mismos filtros, orden y
  paginación. El selector de modelos incluye los de cada backend.
- Entran también los modelos que no estaban en la lista fija: VAT, Ver Para Ser Libre,
  Datacalle, Inspecciones y los que faltaban de CDI, Celiaquía, Comedores y
  Organizaciones. Un modelo nuevo con `SoftDeleteModelMixin` aparece sin registrarlo.
- La vista previa y la restauración de un registro de un backend las calcula y ejecuta
  ese backend. La Papelera sigue siendo solo para superusuarios: el backend vuelve a
  validar sesión, CSRF y superusuario, y no responde por modelos de otras apps.
- Los valores de la vista previa se muestran como texto en HTML, incluso cuando
  contienen caracteres de marcado. La API conserva el texto sin escape HTML.
- Si un backend no responde, el listado muestra el resto y avisa cuál faltó. Una
  restauración sin respuesta no se reintenta ni se da por hecha: se informa y se vuelve
  al listado.
- Con todos los modelos, el listado combinado conserva el tope previo de 200 registros
  por modelo; con un modelo seleccionado pagina en la base, también si es de un backend.
- Sin modelos, permisos, settings ni dependencias nuevas. El esquema de la API web no
  cambia.

## Verificación

- `src/backends/kernel/tests/test_papelera_backends.py` (nuevo): simula el core desplegado
  (solo modelos del kernel) y atiende los pedidos internos con el URLconf real del backend
  de Centro de Familia, con cookies y CSRF. Cubre listado combinado, filtro y paginación
  de un modelo remoto, vista previa, restauración por formulario y por API web, permisos
  del contrato interno, backend caído y consulta a varios backends.
- La regresión de vista previa local comprueba que HTML escape los valores y que la API
  entregue los mismos caracteres como texto.
- Suites existentes de papelera (`test_soft_delete_flows.py`, `test_web_api_papelera.py`,
  `test_soft_delete_registry.py`) sin cambios y en verde.
- No se probó contra backends reales en contenedores separados: la llamada HTTP entre
  procesos se reemplaza por un transporte de test.
