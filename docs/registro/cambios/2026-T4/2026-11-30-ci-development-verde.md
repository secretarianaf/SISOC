# CI de development en verde tras el catálogo de tableros (#2994)

## Qué cambió

Después del merge de #2994, `development` quedó con cuatro checks en rojo. Este
cambio los corrige sin alterar el comportamiento acordado del tablero de
Celiaquía.

1. **Escaneo de secretos**: la nueva entrada de `dashboard/catalogo/tableros.json`
   (línea 472) es otro enlace público de Power BI, igual a los ya aceptados en
   `.gitleaksignore`. Se agregó su huella con el mismo formato.
2. **Arquitectura (imports)**: tres tests del dashboard que viven dentro del
   paquete (`dashboard.test_asignaciones_lote`, `dashboard.test_selector_cdi` y
   `dashboard.test_selector_cdi_ui`) importan `centrodeinfancia.models` para
   armar datos de prueba. Los tests quedan fuera del alcance runtime de los
   contratos (ver cabecera de `.importlinter`), así que se listan en
   `ignore_imports` del contrato de Centro de Infancia.
3. **Guards antes del 405 en `/celiaquia/tablero/`**: la vista respondía 405 a un
   POST antes de autorizar. Ahora autentica y consulta el alcance primero; sin
   permiso responde 403/redirección, y solo un usuario autorizado recibe 405.
   La consulta local de alcance al núcleo se hace siempre como GET, igual que
   la consulta remota, para que el método original no la convierta en "no
   disponible".
4. **Smoke de backends aislados**: sin el núcleo alcanzable, `/celiaquia/tablero/`
   responde 503 por diseño (falla cerrada, cubierto en
   `celiaquia/tests/test_alcance_tablero.py`). El smoke de
   `kernel/tests/test_servicios_backends.py` ahora exige exactamente ese 503
   para esa ruta y mantiene `< 500` para el resto.
5. **Presupuesto de queries del historial de certificaciones**: el sidebar de
   tableros suma tres queries globales por página autenticada (configuración de
   Progresar, configuración de Celiaquía y rol de administración de Datos). El
   presupuesto del test pasó de 9 a 12; las 8 queries propias de la vista no
   cambiaron.

## Verificación

- `lint-imports` y `lint-imports --config .importlinter_celiaquia_config` en
  contenedor: todos los contratos se mantienen.
- `pytest` en contenedor (SQLite) sobre `test_alcance_tablero.py`,
  `test_canonical_guards_sweep.py`, `test_tablero_celiaquia.py`,
  `test_certificacion_prestaciones_web.py` y `test_servicios_backends.py`:
  83 pasan. Se agregó un test que fija la autorización previa al 405 y la
  consulta de alcance por GET.

## Limitaciones

- Las huellas de `.gitleaksignore` dependen del número de línea: si se
  reordena `tableros.json`, hay que actualizarlas.
- Las tres queries globales del sidebar podrían unificarse (por ejemplo, leer
  ambas configuraciones en una sola consulta). Queda como mejora aparte.
