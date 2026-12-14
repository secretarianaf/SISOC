# Cambio: rendimiento de la API que consume la PWA Espacios Comunitarios (#2998)

## Alcance

Hotfix desde `main` para la parte backend del issue #2998. Sin cambios en el
contrato de los endpoints existentes; todo lo nuevo es aditivo.

- `GET /api/users/me/`: `pedir_json_interno` (`src/backends/kernel/core/internal_services.py`)
  registra la duración de la llamada interna cuando supera 500 ms
  (`Servicio interno lento: ... duracion_ms=`) y suma el tipo de error y la
  duración al warning de falla. `UserContextSerializer`
  (`src/backends/sisoc_core/usuarios/api_serializers.py`) calcula perfil y
  alcances una vez por usuario.
- Nuevo `GET /api/pwa/espacios/resumen/`: un item por espacio del alcance PWA
  del usuario con los contadores que la PWA hoy pide de a un espacio
  (`unread_count`, `unread_*_ids`, `unread_espacio_non_rendicion_count`, demás
  claves del resumen de mensajes, `mensajes_no_leidos` y
  `capacitaciones_rechazadas`). Servicio en
  `src/backends/comedores/pwa/services/resumen_espacios_service.py`; reutiliza
  `build_mensaje_espacio_summary`, el alcance de `get_accessible_comedor_ids` y
  la regla de certificados históricos de `capacitaciones_certificados_service`.
  Se hizo como `MensajeEspacioPWAViewSet` (mismos permisos:
  `IsAuthenticated` + `IsPWAAuthenticatedToken`).
- `GET /api/comedores/` acepta `?page_size=N` (máximo 100; por encima aplica
  100; sin el parámetro o con un valor inválido, 10). Se hizo como
  `VATPageNumberPagination`, pero recortando al máximo
  (`src/backends/comedores/comedores/pagination.py`). Para usuarios PWA las
  filas se arman sólo para la página pedida y el chequeo de coordinador se hace
  una vez por request.
- nginx (`docs/operacion/nginx/sisoc-produccion.conf`): `limit_req_status 429`
  y respuesta JSON con `Retry-After: 1`. La regla y los valores pendientes de
  relevar están en `docs/operacion/nginx/README.md`.

## Comportamiento

- La PWA puede reemplazar ~2 requests por espacio por un único request al
  resumen; los contadores coinciden con `/api/pwa/espacios/{id}/mensajes/` y con
  los certificados rechazados de `/api/comedores/{id}/capacitaciones/`. El
  resumen no crea registros de capacitaciones.
- Adoptar el resumen en la PWA queda para un issue de Espacios-Comunitarios; el
  contrato tiene que acordarse con ese equipo.
- `/api/comedores/` agrega una query de conteo por página, pero ya no reconstruye
  todos los espacios en cada página.

## Verificación

Mediciones locales (Docker, SQLite en memoria, `config.settings_all`; usuario
representante con 1 y con 230 espacios, sin comunicados):

| Endpoint | Antes (queries, ms) | Después (queries, ms) |
|-|-|-|
| `/api/users/me/` (1 / 230) | 14, ~35 / 14, ~28 | 14, ~21 / 14, ~18 |
| `contexto_espacios` (1 / 230) | 7 / 7 | 7 / 7 |
| `/api/comedores/` página 1 (230) | 6, ~52 | 7, ~21 |
| `/api/pwa/espacios/resumen/` (230) | no existía: 2 requests por espacio, 11 + 18 queries cada par | 11, ~42 |

Localmente `/api/users/me/` no crece con la cantidad de espacios: la diferencia
PRD/HML no se reproduce con el handler local. Es compatible con la hipótesis H1
del issue (llamada HTTP interna al backend de espacios, con timeout de 4 s).
Confirmarla requiere los logs nuevos en PRD.

Tests nuevos:

- `src/backends/sisoc_core/tests/test_issue_2998_users_me_rendimiento.py`
- `src/backends/comedores/tests/test_issue_2998_pwa_resumen_espacios.py`
- `src/backends/comedores/tests/test_issue_2998_comedores_page_size.py`
- `src/backends/kernel/tests/test_nginx_produccion_contract.py`

Cubren queries iguales con 1 y N espacios, alcance (espacio ajeno, no visible,
coordinador), paridad con los endpoints por espacio, `page_size` y el contrato
del 429. `nginx -t` pasó sobre una copia mínima de la configuración, sin TLS.

No verificado acá (requiere PRD o HML): tiempos reales de `/api/users/me/` y
del resumen, la configuración de `SISOC_BACKENDS` y la definición real de
`limit_req_zone`. El checklist del operador está en
`docs/operacion/nginx/README.md` y en el issue.
