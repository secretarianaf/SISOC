# Cambio: la encuesta de satisfacción de CDI abre en HML (#3095)

## Alcance

En HML, la encuesta pública de CDI (`/centrodeinfancia/encuesta-satisfaccion/`,
canales `url` y `qr`) mostraba «La encuesta no está disponible en este momento».
`GET .../api/iniciar` respondía 503 porque el backend no tenía claves de
Cloudflare Turnstile: sin claves la encuesta no se abre
(`captcha_configurado()` en
`src/backends/cdi/centrodeinfancia/services_encuesta_satisfaccion.py`). Las
claves de prueba automáticas solo se activan con `DEBUG` o en tests
(`src/backends/config/encuesta_cdi_settings.py`), y HML corre sin `DEBUG`.

El issue proponía cargar las variables a mano en el servidor. En cambio, se
versionan en `docker/compose/docker-compose.hml-runtime.yml`, el archivo que solo
selecciona el deploy de HML (`deploy_refresh.sh`), como se hizo con
`FRONT_PAS_ORIGIN` (#2979). Así no depende de una edición manual del `.env`
que el próximo deploy no controla.

- El servicio que atiende `/centrodeinfancia/` es `backend_cdi`
  (`src/backends/config/backends.json`), no `django`. Ese servicio recibe
  `ENCUESTA_CDI_TURNSTILE_SITE_KEY` y `ENCUESTA_CDI_TURNSTILE_SECRET_KEY` con las
  claves de prueba públicas de Cloudflare, que siempre aprueban.
- Se conservan `HOME`, `USER` y el usuario sin root del runtime de HML.

## Comportamiento

- HML: si el `.env` no define las claves (o están vacías), se usan las de prueba
  y la encuesta abre. Si el `.env` define claves reales, ganan las del `.env`
  (`${VAR:-valor_de_prueba}`).
- Producción: sin cambios. No selecciona este archivo y sigue sin claves de
  prueba; la encuesta queda «no disponible» hasta cargar claves reales.
- No cambia código Python ni la regla «nunca sin captcha».

## Verificación

- `src/backends/kernel/tests/test_deploy_encuesta_cdi_turnstile.py`: primero 1
  falla (RED) y después pasa. Junto con `test_deploy_front_pas`,
  `test_hml_runtime_permissions` y `test_deploy_refresh_script`: 64 tests pasan.
- `docker compose config backend_cdi` con los archivos de HML
  (`deploy`, `produccion`, `celery`, `hml-runtime`) y un `.env` sintético:
  vacío da las claves de prueba; con claves definidas da esas claves. Con los
  archivos de producción no aparecen claves de prueba. Se mantienen
  `DJANGO_SETTINGS_MODULE`, `HOME`, `USER` y `user: 10001:1016`.
- Black y Pylint sobre el test nuevo: sin cambios ni avisos.
- Falta confirmar en HML, después del deploy, que `api/iniciar?canal=url`
  responde 200 y que la encuesta abre y se envía.

## Límites y pendientes

- Enviar la encuesta valida el token contra `challenges.cloudflare.com` incluso
  con claves de prueba. Si HML no tiene salida hacia ese dominio, la encuesta
  abre pero el envío falla.
- Producción necesita dar de alta el sitio en Cloudflare Turnstile y cargar las
  claves reales en las mismas variables antes de publicar la encuesta.
