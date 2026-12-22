# Cambio: PAS v2 (`/v2/pas/`) se sirve en HML (#2979)

## Alcance

El PR #2979 llegó a `homologacion` y su deploy terminó bien, pero PAS v2 no se
veía. El servicio `front_pas` solo existía en `docker-compose.yml` (desarrollo),
y el core registra el upstream `pas` solo con `DEBUG` o `FRONT_PAS_ORIGIN`
(`src/backends/config/settings.py`). En HML no se cumplía ninguna de las dos.

Se cambia:

- `docker/compose/docker-compose.deploy.yml`: nuevo servicio `front_pas`
  (`APP=pas-backoffice`, `APP_ROUTE=pas`), con el mismo esquema que `front_celiaquia`.
- `docker/compose/docker-compose.hml-runtime.yml` (solo HML): `django` define
  `FRONT_PAS_ORIGIN=http://front_pas:8080` y conserva `HOME` y `USER`.
- `src/scripts/operacion/deploy_targets.py`: un cambio en
  `src/frontends/apps/pas-backoffice/` despliega `front_pas`.
- `.github/workflows/deploy.yml`: el deploy de HML espera a que `front_pas`
  responda en `/v2/pas/`.

## Comportamiento

- HML sirve PAS v2 en `/v2/pas/` con el proxy del core.
- Producción construye y levanta `front_pas`, pero no define `FRONT_PAS_ORIGIN`:
  el core no enruta `/v2/pas/` y no hay cambio visible. Para habilitar PAS v2 en
  producción hay que definir ese origen en una decisión aparte.

## Verificación

- `pytest src/backends/kernel/tests/test_deploy_targets.py
  src/backends/kernel/tests/test_deploy_front_pas.py`: primero 5 fallas (RED) y
  después 59 tests aprobados.
- Tests de deploy relacionados (`test_hml_runtime_permissions`,
  `test_deploy_refresh_script`, `test_nginx_deploy_contract`,
  `test_deploy_script_paths`): sin fallas. Algunos se omiten fuera del contenedor.
- No se corrió `docker compose config` con los archivos de HML porque requiere el
  `.env` del entorno. El test valida el YAML de cada archivo.
- Falta confirmar en HML después del deploy que `/v2/pas/` carga con una cuenta autorizada.
