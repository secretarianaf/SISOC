# Cambio: API pública de la Encuesta de satisfacción de CDI (210SatisfaccionCDI)

## Alcance
Segunda parte de la encuesta pública y anónima de satisfacción de familias de CDI: la API JSON sin login que va a usar el formulario React. Se apoya en el modelo de `docs/registro/cambios/2026-T4/2026-11-27-encuesta-satisfaccion-cdi-modelo.md`.

- `src/backends/cdi/centrodeinfancia/services_encuesta_satisfaccion.py`: emisión del token, selectores, salas por CDI, IP real y su hash, tipo de dispositivo, captcha, validación y registro del envío, rechazos y purga.
- `src/backends/cdi/centrodeinfancia/views_encuesta_satisfaccion.py` y `src/backends/cdi/centrodeinfancia/encuesta_satisfaccion_urls.py`: cinco rutas bajo `centrodeinfancia/encuesta-satisfaccion/api/` (`iniciar`, `departamentos`, `centros`, `salas`, `enviar`). Se hizo como la DDJJ pública de PAS (`src/backends/pas/pas/web_ddjj.py`): fuera de `/api/web/`, que exige sesión, con cookie CSRF al abrir y respuestas `private, no-store`.
- `src/backends/cdi/centrodeinfancia/management/commands/purgar_encuesta_satisfaccion_cdi.py`: purga diaria.
- `src/backends/config/settings.py`: parámetros `ENCUESTA_CDI_*`. La lectura de las claves de Turnstile está en `src/backends/config/encuesta_cdi_settings.py` para mantener `settings.py` dentro del límite de Pylint sin cambiar las variables, sus valores ni la condición de las claves de prueba.
- `src/backends/config/url_registry.json`: regenerado con las cinco rutas.

## Comportamiento
- **Abrir** (`GET iniciar?canal=qr|url`): emite un token de un solo uso de 60 minutos (se guarda solo su SHA-256), registra el canal (1 QR, 2 URL, 9 sin identificar) y devuelve las 15 preguntas con sus opciones, las provincias y la clave pública del captcha.
- **Selectores:** provincias, departamentos y CDI en estado Activo o Pendiente, no borrados y con provincia y departamento cargados (#2945). Salas: las de las fichas de nómina activas del CDI; sin nómina activa, las seis, con `sala_origen = 2`.
- **Enviar** (`POST enviar`, JSON, header `X-CSRFToken`): valida en este orden y responde un código por caso, que el formulario traduce al texto aprobado de la sección 7.8 de la especificación:

| Caso | Código | HTTP | Motivo de rechazo | Texto |
|-|-|-|-|-|
| token inexistente o vencido | `token_vencido` | 410 | 3 | T-10 |
| token ya usado | `token_usado` | 409 | 3 | T-11 |
| captcha no superado | `captcha` | 403 | 1 | T-08 |
| límite de envíos por IP | `limite` | 429 | 2 | T-09 |
| respuestas o sala faltantes o inválidas | `faltan_respuestas` (con `campos`) | 400 | 4 | T-07 |
| CDI de baja, borrado o sin geografía | `centro_no_disponible` | 409 | 5 | T-12 |
| provincia o departamento que no coinciden con el CDI | `centro_no_coincide` | 400 | 4 | T-13 |
| captcha sin configurar | `no_disponible` | 503 | 1 | T-15 |

- Un envío válido guarda la respuesta con la copia de provincia, departamento, nombre y código del CDI, marca el token como usado en la misma transacción (con el token bloqueado, un doble envío no registra dos respuestas) y devuelve el comprobante de 8 caracteres. Cada rechazo queda en la tabla de rechazos sin las respuestas.
- **IP:** la IP real es la que nginx agrega a `X-Forwarded-For`; el core suma la de nginx, así que se toma la anteúltima (`ENCUESTA_CDI_PROXIES_CONFIABLES = 2`). Los valores anteriores los puede inventar el navegador y no se usan. Se guarda solo el HMAC-SHA256 con `ENCUESTA_CDI_IP_HMAC_KEY` (o `SECRET_KEY` si no se define). Al captcha no se le manda la IP.
- **Captcha:** Cloudflare Turnstile. Sin claves, la encuesta responde «no disponible» y no se abre: nunca funciona sin captcha. En DEBUG y en tests, si faltan, se usan las claves de prueba oficiales de Cloudflare, que siempre aprueban.
- **Límite por IP:** 10 envíos válidos en 24 horas por IP (`ENCUESTA_CDI_LIMITE_IP_24H`). Se cuenta en la base, no en la caché, que es por proceso. Dos envíos simultáneos desde la misma IP en el mismo instante pueden pasar el límite por uno: se aceptó porque el umbral es holgado y se pensó para redes compartidas.
- **Comentarios:** la primera versión no captura texto libre. Por compatibilidad se acepta que el campo esté ausente, sea nulo o la cadena vacía. Cualquier otro valor devuelve HTTP 400 de validación para ese campo, sin guardar ni devolver el contenido, y mantiene disponible el token de la encuesta. Los envíos nuevos guardan el campo nulo.
- **Purga** (`purgar_encuesta_satisfaccion_cdi`): borra `ip_hash` pasados 30 días en respuestas, rechazos y tokens (`ENCUESTA_CDI_RETENCION_IP_DIAS`) y borra los tokens vencidos que nunca se usaron.
- La API no exige login. No hay pantalla todavía: el formulario React es la parte siguiente.

## Pendiente fuera del código
- Infraestructura: cargar `ENCUESTA_CDI_TURNSTILE_SITE_KEY`, `ENCUESTA_CDI_TURNSTILE_SECRET_KEY` y `ENCUESTA_CDI_IP_HMAC_KEY` en producción; permitir la salida de `backend_cdi` hacia `challenges.cloudflare.com`; programar `python manage.py purgar_encuesta_satisfaccion_cdi` una vez por día en el servicio del backend de CDI.
- Si la cantidad de proxies delante del backend cambia, ajustar `ENCUESTA_CDI_PROXIES_CONFIABLES`.
- No hay límite de solicitudes por segundo propio de la aplicación (RNF-03): queda en nginx.

## Verificación
- Extracción de la configuración de Turnstile: Black y Pylint en ambos archivos; 44 tests de la API en SQLite; comparación con la configuración anterior en 36 combinaciones sintéticas de DEBUG, ejecución de tests y variables presentes, ausentes o en blanco. No se usó el servicio externo para esta verificación.
- `pytest src/backends/cdi/centrodeinfancia/tests/test_encuesta_satisfaccion_api.py`: 37 pasan (IP real y su hash, dispositivo, selectores, salas, abrir, cada caso de la tabla, CSRF, captcha sin la IP, purga y comando).
- `pytest src/backends/kernel/tests/test_servicios_backends.py`: 12 pasan, incluido el arranque aislado del backend de CDI con sus rutas nuevas y el registro de URLs al día.
- Suite completa del vertical CDI (`pytest src/backends/cdi -n 6`, sin el build React local): 1399 pasan; fallan los dos tests N+1 del admin de CDI, que fallan igual en local sobre `development`.
- Prueba manual en el entorno local (monolito, puerto 8001), sin sesión: `iniciar`, `departamentos`, `centros` y `salas` responden; `enviar` sin CSRF da 403; con CSRF y respuestas faltantes pasó el captcha real de Cloudflare con la clave de prueba y respondió `faltan_respuestas`, sin guardar ninguna respuesta.
- `black` y `pylint` sobre los archivos tocados: sin observaciones. Gitleaks sobre los archivos tocados: sin hallazgos.
