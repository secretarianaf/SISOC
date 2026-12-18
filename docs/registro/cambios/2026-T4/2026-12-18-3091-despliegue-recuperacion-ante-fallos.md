# Cambio: el deploy distingue fallos antes y después del corte y limita los builds (#3091)

## Alcance

El deploy de producción del 2026-12-17 recibió un `SIGKILL` durante el build,
antes del corte. Como `deploy_refresh.sh` solo informaba la fase en
homologación, el wrapper intentó un rollback completo, que también se
interrumpió y dejó el checkout con cambios tracked. El reintento terminó con un
`exit 1` sin mensaje.

Cambios:

- `src/scripts/operacion/deploy_refresh.sh`: informa `precut` y `cut` en todos
  los entornos. Construye por lotes según `DEPLOY_BUILD_PARALLELISM` (por
  defecto 1 en homologación y producción). Un build fallido dice qué servicios
  fallaron, con qué código y que fue antes del corte.
- `src/scripts/operacion/deploy_verified.sh`: marca `precut` antes del
  fast-forward. Ante un fallo antes del corte solo restaura el checkout. Si el
  checkout está sucio o en otra branch, se frena antes de tocar Docker,
  muestra los archivos y enlaza la recuperación.
- `.github/workflows/deploy.yml`: quita los chequeos de HML y PRD que cortaban
  sin mensaje. El wrapper hace las mismas validaciones antes de cualquier
  cambio.
- `docs/operacion/deploy_automatizado.md`: rollback por fase, paralelismo,
  recuperación del checkout sin descartar cambios y verificación del siguiente
  deploy (SHA, IDs de imagen, `migrate --check`, healthcheck, SISOC, VPSL e
  INET).

## Comportamiento

- Un build interrumpido ya no recrea servicios ni migra: la versión activa
  sigue igual y el log dice `Fallo antes del corte`.
- Un fallo después del corte mantiene el rollback anterior: reconstruye y
  verifica la revisión previa, sin revertir migraciones.
- El deploy no descarta cambios de un checkout sucio; los informa y se detiene.
- QA conserva el build sin límite salvo que se configure
  `DEPLOY_BUILD_PARALLELISM`.

## Verificación

- `pytest` de `test_deploy_refresh_script.py`, `test_deploy_script_paths.py`,
  `test_deploy_workflow.py` y `test_deploy_targets.py`. Primero fallaron por
  el comportamiento nuevo; después pasaron todos.
- Sandbox aislado con git y Docker Compose reales, sobre imágenes descartables:
  1. un build que termina con 137 deja los contenedores con los mismos IDs e
     imágenes y el checkout limpio en la revisión previa;
  2. un checkout con un archivo modificado frena el deploy con el mensaje
     nuevo, sin tocar Docker y conservando el cambio.
- No se ejecutó en real el fallo después del corte (la política local bloqueó
  `git reset --hard` en el sandbox). Lo cubren los tests del wrapper.
- No se tocó el servidor de producción. Recuperar su checkout queda a cargo del
  operador, con el procedimiento documentado.
