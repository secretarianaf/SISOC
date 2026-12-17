# Cambio: cambio y recuperación de contraseña SIIS por enlace (#3015)

## Alcance
Se pidió que una cuenta SIIS pueda definir una nueva contraseña cuando quiera reemplazar la recibida o cuando no la recuerde, sin pedir la actual. Se agregó `POST /api/users/siis/password-reset/request/`, que usan las dos acciones de SIIS.

- Vista: `SIISPasswordResetRequestView` en `src/backends/sisoc_core/usuarios/siis_api_views.py`, registrada en `src/backends/sisoc_core/usuarios/api_urls.py`. Se hizo como `SIISAdminTokenView`: API key con `HasAPIKey`, límite con `hit_rate_limit` y respuesta `429` compartida.
- Servicio: `request_password_reset` y `SIISPasswordResetRequestSerializer` en `src/backends/sisoc_core/usuarios/services_siis.py`. El serializer rechaza campos adicionales como `SIISCreateSerializer`.
- Reutiliza `build_password_reset_link` y `send_password_reset_link` (`src/backends/kernel/users/services_auth.py`) y la pantalla de confirmación `PasswordResetConfirmCustomView`. No cambian el recupero compartido (`/api/users/password-reset/request/`), la web ni el login SIIS.
- Contrato y sesiones: `docs/integraciones/siis_api.md`; colección: `docs/api/postman/SIIS.postman_collection.json`.
- No se agregan modelos, migraciones, settings, dependencias ni permisos.

Fuera de alcance, según el issue: cambio obligatorio al primer ingreso, `current_password` y envío de contraseñas por correo.

## Comportamiento
- El body admite solo `username`. Un correo alternativo u otro campo devuelve `400`. Sin API key válida devuelve `403` antes de buscar la cuenta.
- Toda solicitud válida devuelve `200` con el mismo mensaje genérico. El enlace se envía solo si la cuenta está activa, habilitada para SIIS y tiene correo registrado, y solo a ese correo.
- La cuenta se busca por username igual que el login SIIS (`authenticate`), así el enlace corresponde a la cuenta que luego ingresa.
- Límites: 5 solicitudes por IP y username y 60 por IP cada 15 minutos. El límite por IP acota envíos masivos con muchos usernames; como SIIS llama desde su servidor, lo comparten todas sus cuentas. La elección de valores la propuso el agente.
- El enlace se arma con `DOMINIO` y no con el Host de la solicitud: la llamada es server-to-server y el Host puede ser interno o no público. Es el mismo criterio de los correos de credenciales masivas y generación de usuarios. Decisión propuesta por el agente.
- El enlace vence según `PASSWORD_RESET_TIMEOUT` (3600 segundos por defecto) y deja de servir al cambiar la contraseña. La pantalla aplica `AUTH_PASSWORD_VALIDATORS`. Al confirmar, se eliminan los tokens DRF de la cuenta.
- El correo SIIS usa el asunto `SIIS - Restablecer contrasena` y la plantilla `src/backends/kernel/users/templates/user/password_reset_email_siis.txt`, que aclara que la contraseña de SIIS se administra en SISOC. `send_password_reset_link` admite `subject` y `template_name` opcionales; sin ellos el correo compartido queda igual byte a byte (test `test_shared_reset_email_is_unchanged`).
- Pantalla final del recupero (`/reset/done/`, ruta sin cambios): para cuentas con `acceso_siis` y sin `acceso_web` muestra "Ya podés ingresar en SIIS con tu nueva contraseña." y **Volver a SIIS**, sin el login web, que les respondería 403. El enlace sale del setting nuevo `SIIS_LOGIN_URL` (env `SIIS_LOGIN_URL`, default `https://siis.politicassociales.gob.ar/login`, URL indicada por el usuario); se valida que sea `http(s)` absoluta y nunca se lee de la query. Django usa una marca de sesión de un solo uso (`PasswordResetConfirmCustomView`, `SisocPasswordResetCompleteView`); el front v2 recibe `destino` como campo aditivo del JSON de `WebPasswordResetConfirmView` y lo pasa a `/reset/done/` por `sessionStorage` de un solo uso (`src/frontends/apps/sisoc/src/PasswordReset.tsx`), porque la navegación es una carga completa de documento y no conserva estado del router. Las cuentas con acceso web no cambian.
- Los logs registran solo `user_id`. Si el envío falla se registra el tipo de error sin traceback, porque sus variables locales contienen el enlace, y la respuesta sigue siendo la genérica.
- SISOC no cierra sesiones que SIIS ya tenga abiertas: el login SIIS no emite token SISOC. La guía recomienda a SIIS cerrar su sesión local tras un cambio.

## Verificación
Todo en Docker (imagen de desarrollo del proyecto, SQLite de tests).

- RED antes de implementar: `pytest src/backends/sisoc_core/tests/test_users_siis_password_reset.py`: 21 fallaron, 1 pasó (el test de regresión del recupero compartido).
- GREEN: el mismo archivo pasa completo. Cubre respuesta genérica para cuenta elegible, inexistente, inactiva, sin habilitación SIIS y sin correo; `403` sin API key o con clave inválida y sin consumir el límite; `400` con destino alternativo o body inválido; `429` por cuenta y por origen; recorrido completo sin contraseña actual con login SIIS que acepta la nueva y rechaza la anterior; enlace reutilizado y vencido; política de contraseñas; logs sin enlace, token ni contraseñas; fallo de envío sin filtrar datos.
- `pytest src/backends/sisoc_core/tests src/backends/kernel/tests -n auto`: los únicos fallos (2, `test_issue_2641_http_contracts.py`) también fallan sobre el commit base en el mismo contenedor.
- Recorrido E2E por HTTP real (`live_server` y correo en archivos, script fuera del repositorio) para "cambiar" (con login previo) y "olvido": `200` genérico, un correo solo al registrado, `403` sin API key, contraseña débil rechazada, confirmación `302`, login SIIS nueva `200` y anterior `401`, enlace reutilizado inválido.
- `black`, `pylint` (10.00/10), `makemigrations --check` y `generar_registro_urls` (agrega `api-siis-password-reset-request` a `src/backends/config/url_registry.json`).
- Pantalla final SIIS: RED observado (6 tests Django y 7 del front fallaban antes de implementar). GREEN: `pytest` de `test_users_siis_password_reset.py`, `test_web_password_reset.py`, `test_users_siis.py` y `test_users_auth_flows.py` (142 passed); suites relacionadas de `sisoc_core`, `kernel` y `comedores` (2170 passed); `vitest run apps/sisoc/src/PasswordReset.test.tsx` (22 passed), `eslint` sin hallazgos en los archivos tocados y `tsc` sin errores; `djlint`, `black` y `pylint` (10.00/10) sin cambios pendientes.
- Recorrido en navegador (Chromium headless con Playwright contra `live_server`, escritorio y móvil): una cuenta solo SIIS termina en `/reset/done/` con **Volver a SIIS** apuntando a `https://siis.politicassociales.gob.ar/login`, sin **Volver al login**, el botón recibe foco con teclado y al recargar se ve la pantalla de siempre. No se capturó la variante React porque no hay build congelado del front v2 en el entorno local; está cubierta por los tests de `PasswordReset.test.tsx`.
- No se probó con un servidor SMTP ni contra SIIS real. Falta la verificación en un entorno de prueba con SIIS.

Riesgo residual: el envío es sincrónico, por lo que una cuenta elegible puede tardar más en responder que una no elegible. Los límites de frecuencia y la API key reducen ese uso para enumerar cuentas; no se agregó envío en segundo plano.
