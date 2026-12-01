# Cambio: alcance general para tableros de otro proceso, y DataCalle con asignaciones

## Alcance

Con #2912 los accesos a tableros los da Datos desde "Administración de tableros"
(asignaciones nacional / provincia / CDI). Para un tablero que vive en otro
proceso (Celiaquía) eso se resolvió a mano: una ruta de alcance propia en el
núcleo, un cliente dentro de la vertical y una rama por nombre en
`politicas.py`, `estado_asignaciones.py` y el menú. Este cambio lo generaliza y
suma el tablero de DataCalle (`/datacalle/tablero/`, #3005).

```
/datacalle/tablero/ (proceso dispositivos)
   └─ core.services.alcance_tablero_remoto("datacalle")
        └─ GET /interno/tableros/datacalle/alcance/ (núcleo, solo la cookie de sesión)
             └─ {"estado": inactiva | nacional | provincial + provincias | denegado}
```

- **Núcleo** (`dashboard`):
  - `services/politicas.py`: registro `TABLEROS_REMOTOS` (código, ruta canónica,
    nombre de ruta y del proxy). El menú, la visibilidad y el estado de las
    asignaciones recorren el registro; las configuraciones activas se leen en
    una consulta (`configuraciones_remotas_activas`). Se conservan los nombres de
    Celiaquía (`configuracion_celiaquia`, `es_ruta_celiaquia`, `RUTA_CELIAQUIA`…).
  - `services/alcance_remoto.py` + `AlcanceTableroView`: ruta general
    `interno/tableros/<codigo>/alcance/` (`dashboard_alcance_tablero`); un código
    fuera del registro da 404. La ruta de Celiaquía
    (`dashboard_alcance_celiaquia`) sigue igual y usa el mismo servicio.
  - `ConfiguracionTableroInterno`: la restricción acepta `datacalle`.
  - Migración `dashboard/0011_datacalle_configuracion`: amplía la restricción y
    crea la ficha "2da convocatoria" (pk 300501, grupo "DataCalle",
    `ruta_interna=/datacalle/tablero/`) con su política **activa**. El tablero
    es nuevo: nadie lo usa con la política anterior, y así los accesos los da
    Datos desde el primer día. Si la ficha o la configuración ya existen, no se
    tocan. La reversión se niega mientras exista la configuración (como `0009`).
  - `catalogo/tableros.json`: la misma ficha (misma pk y slug), al final del
    archivo para no correr las líneas de `.gitleaksignore`.
- **Kernel**: `core/services/alcance_tablero_remoto.py`, el cliente de
  Celiaquía con el código como parámetro (mismo contrato: solo la cookie de
  sesión, Host y X-Forwarded-Proto; 4 s; sin redirecciones; respuesta validada;
  ante cualquier duda `no_disponible`). **Celiaquía no se modifica**: sigue con
  su cliente; pasarla al general queda para otro cambio.
- **DataCalle**: `views_tablero.tablero` consulta el alcance antes que el método
  (403 antes que 405): `no_disponible` → 503; `nacional` / `provincial` → datos
  recortados; `denegado` o `inactiva` → 403. Sin permisos propios ni sistema
  paralelo: se quitan las llaves `view_tablero_datacalle` y `..._nacional` y su
  migración `datacalle/0005` del #3005.
- **Despliegue**: `SISOC_CORE_ORIGIN` en `dispositivos_runtime/settings.py` y en
  `backend_dispositivos` de `docker/compose/docker-compose.deploy.yml` (igual que
  `backend_celiaquia`). Sin origen, el proceso aislado falla cerrado (503).
- `config/url_registry.json` y `config/middlewares/admindocs.py` (patrón
  general de la ruta de alcance); `kernel/tests/test_servicios_backends.py`
  exige el 503 de `/datacalle/tablero/` sin núcleo.

Sumar otro tablero de otro proceso: una entrada en `TABLEROS_REMOTOS`, el
código en la restricción (con su migración) y consumir el alcance desde la
vista con `alcance_tablero_remoto`.

## Comportamiento

- Con la política de DataCalle activa (como queda al migrar), ve el tablero y
  su entrada del menú solo quien tenga una asignación nacional o provincial; el
  superusuario sin asignación no lo ve. Una asignación CDI no da alcance.
- Si la política se apaga, nadie entra (no hay política anterior: el tablero es
  nuevo y no hay accesos que migrar).
- El núcleo inaccesible o una respuesta dudosa nunca se toman como "inactiva":
  responden 503.

## Verificación

- `pytest --create-db` de `sisoc_core/dashboard/`, `dispositivos/tests/`,
  `celiaquia/.../test_alcance_tablero.py`, `sisoc_core/tests/test_web_navigation.py`
  y `kernel/tests/test_servicios_backends.py` (incluida toda la suite de
  Celiaquía, sin cambios).
- `black`, `pylint` (10/10), `makemigrations --check`, `url_registry.json`
  regenerado.
