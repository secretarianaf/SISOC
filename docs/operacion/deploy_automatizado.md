# Deploy automatizado con self-hosted runners

Estado: runbook operativo para automatizar el deploy de SISOC en QA, homologacion y produccion usando GitHub Actions con runners self-hosted instalados en cada servidor de aplicacion.

Los jobs de deploy operan sobre el checkout provisionado en cada servidor. Los
jobs de promocion usan runners de GitHub y una GitHub App acotada para respetar
las rulesets y habilitar auto-merge.

## Flujo operativo

| Entorno | Branch | GitHub Environment | Runner labels | Variable requerida |
| --- | --- | --- | --- | --- |
| QA | `development` | `qa` | `self-hosted`, `sisoc-qa` | `APP_ROOT` |
| Homologacion | `homologacion` | `homologacion` | `self-hosted`, `sisoc-homologacion` | `APP_ROOT` |
| Produccion | `main` | `production` | `self-hosted`, `sisoc-produccion` | `APP_ROOT` |

En cada push o dispatch a la branch del entorno, GitHub agenda el job
correspondiente. El runner local:

1. resuelve `APP_ROOT` desde la variable del Environment;
2. entra al checkout provisionado en el servidor;
3. verifica que `origin/<branch>` siga siendo el SHA exacto que disparó el
   workflow, antes de bajar Docker;
4. ejecuta `deploy_verified.sh`, que registra la revision previa, refresca
   solo SISOC y valida migraciones y healthcheck;
5. si falla antes del corte (por ejemplo, un build), solo restaura el checkout:
   la version activa no cambio. Si falla despues del corte, vuelve
   automaticamente al commit anterior, reconstruye el stack y verifica la
   recuperacion (ver [Rollback](#rollback)). Las migraciones de base de datos
   no se revierten automaticamente.

En **QA**, el workflow primero hace un fetch limitado de `development`, verifica
que sea el SHA del evento y aplica `merge --ff-only` antes del downtime. Luego
invoca `deploy_verified.sh --skip-pull --expected-revision <SHA>`: el pull ya
quedó realizado y no debe repetirse dentro del helper. Si el SHA remoto avanzó,
el job falla sin bajar Docker y no habilita una promocion.

Como el entrypoint del contenedor aplica migraciones durante el arranque, QA,
homologación y producción consultan ambos checks mediante sondeo acotado: continúan apenas
las migraciones y el healthcheck responden, o publican el último error después
del límite. HML y PRD extraen `deploy_verified.sh` del SHA verificado, con
`SISOC_ROOT_DIR` apuntando al checkout real. Los tres entornos usan
`--without-mobile`: cada PWA se construye y despliega desde su propio
repositorio.

El script existente conserva las validaciones operativas: lee `ENVIRONMENT`
desde `.env`, valida branch esperada, ejecuta `docker compose config -q`, baja
el stack sin volumenes, hace `git fetch` y un `merge --ff-only` de la referencia
ya verificada, y levanta con `up -d --build`.
El modo manual legacy `--with-mobile` conserva el transporte autenticado de
Espacios Comunitarios y comprueba el fetch antes del downtime. Los repositorios
PWA son privados. El acceso, contrato de build, registro de apps habilitadas,
recuperacion y transicion de Nginx se detallan en [deploy PWA](deploy_pwas.md).

## Preparación coordinada de SISOC y satélites

`preparar-deploy` deja los PRs finales **de SISOC** sin mergear ni armar, pero
**promueve, mergea y despliega automáticamente los satélites durante el pre-deploy**
con el alcance autorizado. No espera al futuro release SISOC. SISOC sigue usando
`--without-mobile`; cada satélite conserva workflow, CI y gates propios. Esta
coordinación mediante la skill no agrega scripts ni cambia esos workflows.

La solicitud de ejecutar satélites autoriza el plan acotado cuando están resueltos
sus destinos, operaciones y cuenta/sesión; reutilizar autorización vigente sin
pedir aprobación por cada paso. Si falta ese alcance, preguntar solo lo faltante.
No equivale a acceso SSH, credenciales nuevas ni bypass de protecciones o gates
humanos. Editar esta skill no ejecuta los despliegues que describe.

En cada preparación leer `src/scripts/operacion/pwas.json` y
[deploy PWA](deploy_pwas.md). Hoy incluye Espacios Comunitarios, DataCalle, Gestionar
e Inspecciones; obtener la lista del archivo. Incluir deshabilitados con motivo,
sin activarlos. Las lecturas y mutaciones requieren el alcance correspondiente.

El expediente registra por componente y entorno:

- ramas y SHA head/base, rango completo y PR; usar `development -> main` solo donde
  el flujo vigente lo confirme, sin imponer ramas o inputs comunes;
- CI del head, backend **efectivamente desplegado**, versión/contrato compatible y
  fase transitoria segura. Si requiere un backend futuro o falta prueba, bloquear
  el componente antes del merge; no confundir rama `main` con servicio desplegado;
- PR mergeado y su SHA efectivo, mecanismo de deploy, run/job aplicable, conclusión
  terminal y revisión efectivamente desplegada, separados de prueba funcional;
- dependencias, permisos/gates, efectos descendentes automáticos y sus destinos
  autorizados, recuperación compatible y resultados parciales.

La skill reutiliza/crea el PR autorizado, espera CI, revalida head/base y mergea
sin bypass; fija el head con `--match-head-commit` cuando usa `gh pr merge`. Esto no
fija atómicamente la base: si avanza, revalidar el resultado. Si el merge dispara
un deploy, seguir ese run sin dispatch duplicado; si requiere dispatch manual,
verificar comando/inputs y SHA objetivo en ese repo antes de ejecutarlo una vez.
Esperar el resultado en primer plano y comprobar job, entorno y SHA efectivos.
Un PR en cola, run/job omitido, CI verde o HTTP 200 no demuestra deploy ni E2E.
Las aprobaciones humanas pendientes se informan como bloqueo, no se automatizan.

"Sin cambios verificado" requiere comparación y evidencia; omitir PR/redeploy
innecesario. Desconocido, CI fallido, SHA distinto, timeout o deploy incompleto
bloquea dependientes: informar qué cambió y qué sigue anterior. No hay atomicidad,
retry ciego ni rollback automático de migraciones/datos. No desplazar por defecto
un satélite incompatible hasta después de SISOC: requiere decisión/plan explícito.
Para PWA distinguir bundle servido, cliente y service worker/caché sin borrar
almacenamiento ni datos pendientes de sincronización.

Las plantillas de la skill contienen la matriz y la secuencia operativa. La
restricción de no mergear ni armar PRs finales y el ciclo semanal HML se conservan
para SISOC; no describen los PRs satélite ya mergeados durante el pre-deploy.

## Front v2 SISOC (`front_sisoc`)

El servicio `front_sisoc` (imagen de `docker/frontends/Dockerfile` con `APP=sisoc`) sirve el build React compartido en
`/v2/sisoc/` y `/v2/sisoc/assets/`. El core lo proxea con el upstream `sisoc` de `FRONTEND_V2_UPSTREAMS`
(`FRONT_SISOC_ORIGIN`, por defecto `http://front_sisoc:8080`). `deploy.yml` verifica `/v2/sisoc/` en QA, HML y producción.

Las entradas `web_preview_*` leen un build congelado (`index.html` + `assets/`) que reciben por argumento; el setting
`SISOC_REACT_BUILD_DIR` apunta a esa carpeta (vacío por defecto: sin build congelado). El stage `export` de
`docker/frontends/Dockerfile` deja solo el `dist` para copiarlo a la imagen de cada runtime que monte entradas.

Como ese build vive dentro de las imágenes de Django, un cambio en `src/frontends/apps/sisoc/`, en los paquetes compartidos,
la configuración o el lockfile de `src/frontends/`, o en `src/scripts/frontends/` no alcanza con recrear `front_sisoc`:
`deploy_targets.py` suma el core (`@core`) y todo servicio que declara `SISOC_REACT_BUILD_DIR` en
`docker/compose/docker-compose.deploy.yml` (con los procesos que corren su mismo código). El resto de las apps (`inet`, `vpsl`,
`celiaquia`) sigue desplegando solo su `front_<x>`.


## Activación de las pantallas React por vertical (#2785)

Las pantallas migradas están **activas por defecto**: sin la variable `REACT_VERTICALES_ACTIVAS` se montan todas las
claves de `react_activation.REGISTRO`, siempre que el entorno tenga el build congelado. Se controlan con
`REACT_VERTICALES_ACTIVAS` en el core y en los runtimes. Claves: `core` (páginas del core), `insumos`, `ciudadanos`, `audittrail`, `dashboard`,
`encuestas`, `usuarios`, `pas`, `vat`, `cdi`, `cdf`, `comedores`, `dispositivos`, `inspecciones`, `ocr`
(`src/backends/kernel/core/react_activation.py`). 

| Valor de `REACT_VERTICALES_ACTIVAS` | Resultado |
| --- | --- |
| sin definir | todas las claves activas |
| `ninguna` (o definida y vacía) | nada se monta: ruteo idéntico al anterior, Django sirve todo |
| lista (`pas,cdi`) | solo esas claves |

Sin build congelado (`SISOC_REACT_BUILD_DIR` sin `index.html`) no se monta nada, con cualquier valor. **Producción
también recibe React al promover**, salvo que ese entorno defina `REACT_VERTICALES_ACTIVAS=ninguna` (o una lista).
Ojo: un `env_file` o un compose que pase la variable vacía (`REACT_VERTICALES_ACTIVAS=`) la apaga.

Requisitos por entorno, antes de la primera vertical:

1. Imagen con el build congelado: `SISOC_REACT_BUILD_DIR=/opt/sisoc-react` en el core y en los runtimes, y
   `front_sisoc` respondiendo en `/v2/sisoc/` (lo verifica `deploy.yml`).
2. G1: el mismo `SECRET_KEY` (y `SECRET_KEY_FALLBACKS`) en el core y en todos los runtimes, `SISOC_BACKEND` correcto
   en cada runtime, gunicorn con `RAW_URI` y timeouts 75 s (core) / 65 s (runtimes). G1 no se probó todavía con
   nginx ni con carga real: mirar errores 403/503 de `/api/web/` en los logs durante la primera activación.

Encendido de una vertical (QA, luego HML, luego producción):

1. Por defecto ya está activa. Para limitar un entorno, definir `REACT_VERTICALES_ACTIVAS` con las claves deseadas y reiniciar el core y el runtime de esa vertical.
2. Recorrer las pantallas de la vertical con un usuario con permisos y con uno sin permisos: mismas pantallas,
   mismos permisos y mensajes que en Django; exportaciones y descargas siguen funcionando.
3. Dejar registrado en `docs/registro/` la fecha, el entorno y el retorno ("Retorno: quitar la clave y reiniciar").

Vuelta atrás: definir `REACT_VERTICALES_ACTIVAS=ninguna` (o quitar la clave de la lista) y reiniciar el core y el runtime;
Django vuelve a servir las páginas. No hay datos que revertir: las APIs web ejecutan las vistas nativas.

Para probar la primera vertical, empezar por `pas`. La imagen de `backend_pas` incluye también el build de la app de
DDJJ pública en `/opt/sisoc-pas-react`. El compose de deploy asigna esa ruta a `SISOC_REACT_PAS_BUILD_DIR` solo en PAS.
Con PAS activo y el build disponible, los enlaces de invitación y la confirmación conservan sus URLs canónicas y se
renderizan en React sin exigir sesión al invitado. Los assets se sirven bajo `/pas/ddjj/react/assets/`.
Si se desactiva PAS o falta el build, vuelven las vistas Django. Verificar invitación vigente, enlace usado/vencido,
confirmación y descarga protegida; el build de la app pública no autoriza acceso al backoffice.
## Movimiento de documentos CDI en el deploy

`deploy_refresh.sh` ejecuta `mover_documentacion_cdi --aplicar` en el servicio `migrator` (que monta `./media`) despues de las migraciones, en cada deploy que despliega servicios (completo o selectivo, con o sin `MIGRAR`). Es idempotente: los deploys posteriores no mueven nada. Un fallo del comando detiene el deploy; los `CONFLICTO`, `PENDIENTE`, `EN USO`, `FALTANTE` y `OMITIDO` se listan con el prefijo `[REVISAR-CDI]` en el log sin fallarlo. El deploy no toma backup de `media/`. Detalle y reversa en `docs/operacion/comandos_administracion.md` (seccion "Centro de infancia (CDI)"). El cierre de `/media/cdi/` en Nginx sigue siendo manual por entorno.

## Inspeccion de talla legacy en produccion

Con 0042 sin operación de base de datos y 0043 restaurando `talla` a texto, el
deploy normal no debe ejecutar una reparación de datos. El workflow
`Despliegue automatizado`, despachado sobre `main`, expone únicamente una
acción manual de lectura para diagnóstico:

1. `inspect-cdi-talla-blockers`: informa solo la categoria de los ids 7, 237 y
   242, sin imprimir valores ni datos de personas.
La inspección sigue sujeta al Environment `production` y rechaza el trabajo
si `origin/main` avanzó desde el dispatch. Antes de abrir Django, archivan el
SHA aprobado en un directorio temporal aislado, sin modificar el checkout que
sirve a produccion; tambien validan host configurado, servidor y schema de DB
contra los contratos `PROD_EXPECTED_DB_*`. Cualquier diferencia falla sin leer
ni modificar las filas. El camino mutante que asignaba `NULL` ya no se expone.

## Promocion descendente por deploy verificado

La cadena es estrictamente secuencial:

1. `main` se despliega en produccion despues de la aprobacion del Environment;
2. solo si ese deploy termina bien se arma `main -> homologacion`;
3. el push resultante despliega HML;
4. solo si HML termina bien se arma `homologacion -> development`;
5. el push resultante despliega QA.

Cada tramo usa una rama tecnica `automation/promote-<origen>-to-<destino>` y
auto-merge nativo. Antes de modificarla se comprueba que la punta de la rama
origen siga siendo exactamente el SHA desplegado; un run obsoleto no promueve
codigo nuevo. GitHub integra el PR únicamente cuando los checks y la ruleset
del destino están verdes.

Un conflicto deja el PR abierto, falla el job y no despliega ese entorno. No se
usan force push, rebase automático ni resolución automática de conflictos. Las
mutaciones de PR se autentican con el token técnico acotado que se documenta
más abajo, nunca con un PAT personal ni con un merge directo.

## Promoción semanal `homologacion -> main`

El PR final exacto `homologacion -> main` se prepara con la skill
`preparar-deploy`: sincroniza `main`, `homologacion` y `development` con PRs de
saneamiento y crea el PR final en draft con `release-preparation: pending`, que
el orquestador reconoce pero no arma. El día del deploy se arma con
`gh workflow run release-orchestrator.yml -f release_pr=<PR final>`.

El flujo con PR de preparación sigue soportado: un PR
`codex/predeploy-dev-main-AAAAMMDD -> homologacion` con el marker
`release-final-pr` arma el PR final apenas se mergea. Ambos PRs incluyen
metadata y evidencia para generar los artefactos spec-as-source desde el diff
real.

Al armarse el PR final, `.github/workflows/release-orchestrator.yml`
continúa por eventos: deja listo el PR final, crea el check pendiente
`release_baseline` y habilita su auto-merge. Cuando los otros checks están
verdes y `homologacion` contiene el `main` más reciente, crea el tag anotado
`AAAA.MM.DD-stable` apuntando al `main` que se reemplaza, publica su release de
baseline y recién entonces completa `release_baseline`. El tag no se
sobreescribe: si el nombre ya apunta a otro SHA, el workflow se bloquea para
conservar un rollback inequívoco.

Para una segunda promoción explícitamente autorizada del mismo día, agregar
`<!-- release-sequence: 2 -->` al body final. La secuencia es un entero positivo
seguro y único: omitirla equivale a 1 y conserva `AAAA.MM.DD-stable`; 2 usa
`AAAA.MM.DD-2-stable` sobre el main previo de esa segunda promoción. No cambia
la fecha ni se mueve el tag original. Repetir una secuencia solo es idempotente
si el tag ya identifica el mismo baseline; otro SHA se rechaza. Valores
presentes inválidos o duplicados no arman el PR. El check incluye la identidad
del tag y la revalida junto con head/base antes de concluir éxito; creación,
release y comentario final usan el mismo tag seleccionado. No existe selección
automática del próximo número ni excepción para PRs directos a main. La App,
los checks de CI, la ruleset y el Environment humano permanecen obligatorios.

El workflow toma el script de `homologacion`. Los disparos `schedule` y
`workflow_run` leen el YAML de la rama por defecto (`development`) y el cierre
de PRs hacia `homologacion` lee el de `homologacion`: un cambio en el
orquestador debe llegar a las dos ramas antes del pre-deploy siguiente.

El body del PR final también fija el SHA de `homologacion` analizado. Un push
posterior no se promueve por accidente: deja el PR bloqueado hasta que se vuelva
a correr `preparar-deploy` y actualice el snapshot.

El PR final no produce un deploy automático sin intervención: el job de
`production` queda sujeto a Required reviewers del Environment. Si `main`
avanzó antes de esa aprobación, el job obsoleto se omite y se debe aprobar el
job del SHA actual.

## Instalar runner por entorno

Los runners deben registrarse en la organizacion `secretarianaf`: los
repositorios despliegan en forma independiente y un runner registrado solo en
`secretarianaf/SISOC` no puede ejecutar los workflows satelite.

En **Organization Settings -> Actions -> Runner groups**, configurar el grupo
`Default` con acceso `Selected repositories` exclusivamente para:

- `secretarianaf/SISOC`
- `secretarianaf/Espacios-Comunitarios`
- `secretarianaf/DataCalle`
- `secretarianaf/Gestionar`
- `secretarianaf/Inspecciones` (confirmado en el grupo el 2026-10-27)

No quitar repositorios existentes al corregir el acceso de SISOC.
SISOC es publico: ademas de seleccionarlo, el grupo debe permitir repositorios
publicos (`allows_public_repositories: true`). Mantener `visibility: selected`;
permitir publicos no equivale a abrir el grupo a todos los repositorios.
Esta habilitacion requiere autorizacion explicita por su impacto de seguridad:
no ejecutar codigo de PR/forks en los runners de deploy. Cualquier restriccion
adicional por workflow debe preservar los deploys de los repos satelite.

Ejecutar en el servidor de aplicacion de cada entorno con el usuario operativo
del deploy, por ejemplo `sisoc-deploy`. Reemplazar `<TOKEN_REGISTRO>` por un
token de registro organizacional nuevo; expira despues de una hora. Durante la
migracion usar un directorio nuevo y mantener activo el runner de repositorio
hasta verificar que el organizacional aparece online y acepta un job del
entorno.

```bash
sudo -iu sisoc-deploy
mkdir -p ~/actions-runner-org-<entorno>
cd ~/actions-runner-org-<entorno>

RUNNER_VERSION=<version-vigente>
curl -o actions-runner-linux-x64.tar.gz -L \
  "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-x64-${RUNNER_VERSION}.tar.gz"
tar xzf actions-runner-linux-x64.tar.gz

./config.sh \
  --url https://github.com/secretarianaf \
  --token <TOKEN_REGISTRO> \
  --name sisoc-<entorno>-org \
  --labels sisoc-<entorno> \
  --unattended
```

Usar el label final segun entorno:

| Entorno | `--name` sugerido | `--labels` |
| --- | --- | --- |
| QA | `sisoc-qa-org` | `sisoc-qa` |
| Homologacion | `sisoc-homologacion-org` | `sisoc-homologacion` |
| Produccion | `sisoc-produccion-org` | `sisoc-produccion` |

Instalar y arrancar como servicio:

```bash
sudo ./svc.sh install sisoc-deploy
sudo ./svc.sh start
sudo ./svc.sh status
```

No detener ni desregistrar el runner anterior todavia. Antes, verificar:

1. El grupo que contiene `sisoc-<entorno>-org` incluye explicitamente
   `secretarianaf/SISOC` entre los repositorios seleccionados y, si es publico,
   permite repositorios publicos. Si `restricted_to_workflows` esta activo,
   confirmar que admite el workflow y la referencia de SISOC que se va a usar.
2. El runner organizacional esta online/`Idle` y tiene los labels
   `self-hosted` y `sisoc-<entorno>`.
3. Un job de deploy **de SISOC**, no solo de un repo satelite, tomo el runner
   `sisoc-<entorno>-org` y termino correctamente. Usar un deploy autorizado del
   entorno; no disparar ni aprobar produccion solo para esta comprobacion.
   Estar online o completar un deploy satelite no prueba acceso de SISOC.

Comprobar grupo, repositorios y asignacion del job con `gh api`:

```bash
gh api orgs/secretarianaf/actions/runner-groups
gh api orgs/secretarianaf/actions/runner-groups/<GID>/repositories
gh api orgs/secretarianaf/actions/runner-groups/<GID>/runners
gh api repos/secretarianaf/SISOC/actions/runs/<RUN_ID>/jobs
```

Recien entonces ejecutar
`sudo ./svc.sh stop` y `sudo ./svc.sh uninstall` desde el directorio del runner
de repositorio anterior; eliminar su registro en GitHub despues de comprobar
que no hay jobs en curso. Esta secuencia deja rollback inmediato al servicio
anterior si el runner organizacional no conecta.

## Permisos locales del runner

El usuario del runner debe tener:

- pertenencia al grupo `docker` o permisos equivalentes para ejecutar `docker compose`;
- permisos de lectura/escritura sobre `APP_ROOT`;
- acceso Git al remoto de SISOC con la deploy key `github-sisoc`;
- acceso de solo lectura a las PWA privadas habilitadas, con identidades
  dedicadas segun [deploy PWA](deploy_pwas.md); Espacios Comunitarios conserva
  la carpeta historica `/sisoc/SISOC-Mobile`;
- `.env` real del entorno presente en `APP_ROOT` con permisos `600`;
- branch correcta para el entorno (`development`, `homologacion` o `main`).

Validacion minima en cada servidor:

```bash
id sisoc-deploy
docker compose version
git -C "$APP_ROOT" branch --show-current
git -C "$APP_ROOT" rev-parse --short HEAD
git -C "$APP_ROOT" remote -v
test -f "$APP_ROOT/.env" && ls -l "$APP_ROOT/.env"
```

## Configurar GitHub

Crear los Environments del repositorio:

- `qa`
- `homologacion`
- `production`

En cada Environment, crear la variable:

```text
APP_ROOT=<ruta-real-del-checkout>
```

No hardcodear una ruta global: los servidores existentes pueden usar rutas distintas, por ejemplo `/opt/sisoc/SISOC` o `/opt/ssies/SISOC-Backoffice`.

En `production`, configurar Required reviewers. Esa regla materializa la
aprobación manual antes de que el job de producción corra en el runner
self-hosted.

Mantener la ruleset base `Proteccion` para `development`, `homologacion` y
`main` con `deploy_guard`, `architecture_imports`, `gitleaks` y
`sync_pr_artifacts`, sin exigir rama al día; y la ruleset `Promocion automatica
a main`, exclusiva de `main`, que suma `release_baseline` con fuente en la
GitHub App `secretarianaf SISOC Release` y exige que la rama esté al día. Con
ella activa, a `main` solo llega el PR final programado: un PR directo nunca
recibe `release_baseline`. Ambas dejan el conteo de aprobaciones en cero. Habilitar Auto-merge en el repositorio. Estas opciones requieren
rol de administrador y complementan, no sustituyen, los gates versionados.

Crear una GitHub App privada de servicio, instalada solamente en
`secretarianaf/SISOC`, sin webhooks. Debe recibir permisos de repositorio en
escritura para `Contents`, `Pull requests`, `Checks` e `Issues` (`Metadata` es
lectura implícita); no necesita permisos de `Actions`. En **Settings → Secrets
and variables → Actions**, crear:

```text
Variable: RELEASE_AUTOMATION_APP_CLIENT_ID=<Client ID de la GitHub App>
Secret:   RELEASE_AUTOMATION_APP_PRIVATE_KEY=<PEM de una private key vigente>
```

Los workflows generan un installation token temporal, restringido al repositorio
actual, con `actions/create-github-app-token@v3`. No usar un PAT personal ni el
`GITHUB_TOKEN`: este último no dispara los workflows posteriores y un PAT no
puede emitir los check-runs requeridos por `release_baseline`. El workflow falla
con `SETUP_BLOCKED` hasta que existan la variable y el secreto.

Los workflows habilitan el auto-merge nativo; no hacen merge directo ni
despachan el deploy de forma explícita.

## Seguridad

- Solo `.github/workflows/deploy.yml` debe usar estos runners self-hosted.
- No correr workflows de PR ni jobs que ejecuten codigo no confiable en los runners de deploy.
- Registrar los runners a nivel organizacion y limitar el grupo a los
  repositorios autorizados arriba. No habilitar acceso general a repositorios futuros.
- Mantener labels exclusivos por entorno. No agregar `self-hosted` sin el label
  `sisoc-qa`, `sisoc-homologacion` o `sisoc-produccion` en ningun workflow de
  deploy.
- No commitear secretos ni `.env` reales. Los `.env` viven en cada servidor con `chmod 600`.
- Rotar tokens de registro inmediatamente si se exponen durante la instalacion.
- Mantener el acceso SSH/VPN segun el modelo actual; el runner elimina la necesidad de SSH manual desde GitHub, no abre los servidores a Internet.

## Rollback

`deploy_verified.sh` decide el rollback segun la fase en la que fallo
(#3091). `deploy_refresh.sh` informa la fase al wrapper en los tres entornos:

| Fase | Que paso | Que hace el wrapper |
| --- | --- | --- |
| Antes del corte (`precut`) | Fallo el fast-forward, `compose config`, la planificacion o un build. Los servicios en ejecucion y la base no cambiaron. | Informa `Fallo antes del corte`, restaura solo el checkout (`git reset --hard` a la revision previa) y no recrea servicios. |
| Despues del corte (`cut`) | Ya empezo `down`, la migracion, el movimiento de documentos CDI o el `up`. | Informa `Fallo despues del corte`, restaura el commit anterior, reconstruye el stack anterior y verifica migraciones y salud. |

El corte empieza justo antes del primer paso que cambia lo que corre o sus
datos. Construir todas las imagenes queda antes del corte: un build
interrumpido (por ejemplo, un `SIGKILL`) no toca la version activa.

Este rollback cubre checkout y contenedores, no revierte migraciones de base de
datos. Para una migracion incompatible se mantiene el procedimiento de
`docs/operacion/infraestructura.md`, seccion 9, incluyendo el backup acordado.
Que el checkout vuelva a la revision previa no significa que la base volvio.

### Paralelismo de builds

Compose construye todas las imagenes a la vez. En produccion eso coincidio con
la interrupcion del build de #3091 (no se confirmo falta de memoria) y la
recuperacion manual funciono con builds secuenciales. `deploy_refresh.sh`
construye por lotes segun `DEPLOY_BUILD_PARALLELISM`:

| Valor | Efecto |
| --- | --- |
| sin definir | `1` en homologacion y produccion; sin limite en QA y desarrollo |
| `0` | Sin limite: un solo `docker compose build` como antes |
| `N` | Lotes de `N` servicios por `docker compose build` |

Se define en el entorno del runner o en el `.env` del checkout. No depende de la
version de Buildx: el limite propio de Compose (`--parallel`) requiere Buildx
0.38 o posterior. Si un lote falla, el log dice que servicios fallaron, con que
codigo y que fue antes del corte.

### Checkout con cambios despues de un fallo

Si una restauracion se interrumpe, el checkout puede quedar con cambios
tracked o staged. El siguiente deploy se frena antes de tocar Docker o la base e informa
la cantidad de archivos y los primeros 20. No los descarta solo: podria haber
cambios manuales.

Recuperacion sin descartar cambios ni tocar datos, configuracion o volumenes:

1. Confirmar que no hay un job de deploy en curso.
2. Guardar evidencia: `git -C "$APP_ROOT" status --porcelain`,
   `git -C "$APP_ROOT" rev-parse HEAD` y la revision de las imagenes en uso
   (ver la verificacion de abajo).
3. Preservar los cambios en una rama o un archivo de patch fuera del checkout
   (`git -C "$APP_ROOT" diff HEAD > <ruta-segura>.patch`, que incluye lo
   staged). Antes de un `stash`,
   revisar que ningun archivo sin trackear quede en una ruta que el commit
   destino convierte en directorio o archivo: el `stash` lo borraria.
4. Con autorizacion del operador, volver el checkout a la revision que corre
   y relanzar el job del commit aprobado. `.env`, `media/` y los volumenes no
   son parte del checkout y no se tocan.

### Verificacion del siguiente deploy autorizado

El Summary del job es la primera evidencia, pero el SHA del checkout no prueba
que los contenedores usen esas imagenes. Con `C` como el comando Compose de
produccion (`docker compose -f docker/compose/docker-compose.deploy.yml -f
docker/compose/docker-compose.produccion.yml --project-directory "$APP_ROOT"`):

| Que | Comando | Esperado |
| --- | --- | --- |
| SHA del checkout | `git -C "$APP_ROOT" rev-parse HEAD` | El SHA aprobado de `main` |
| Imagenes en uso | `$C ps -q \| xargs docker inspect --format '{{.Name}} {{.Config.Image}} {{.Image}}'` | Tags `sisoc/*:<SHA>` del deploy, o de un SHA anterior solo en servicios que el plan selectivo no recreo |
| Migraciones | `SISOC_RELEASE_SHA=<SHA> $C --profile migrate run --rm -T migrator python manage.py migrate --check` | Exit 0 |
| Salud | `bash "$APP_ROOT/src/scripts/infra/healthcheck_prod.sh"` | Exit 0 |
| SISOC, VPSL e INET | `$C exec -T front_sisoc wget -q -O /dev/null http://127.0.0.1:8080/v2/sisoc/` (igual con `front_vpsl` en `/v2/vpsl/` y `front_inet` en `/v2/inet/`) | Exit 0 |

Registrar en el issue o PR del release el SHA, los IDs de imagen y el
resultado de cada fila. Un workflow fallido no significa que cambio la version
en ejecucion: comprobarla con esta tabla.

Este rollback cubre checkout y contenedores, no revierte migraciones de base de
datos. Para una migracion incompatible se mantiene el procedimiento de
`docs/operacion/infraestructura.md`, seccion 9, incluyendo el backup acordado.

## Limpieza de imagenes

Cada deploy construye imagenes `sisoc/*` con el SHA en el tag. Despues de un
deploy verificado, `deploy_verified.sh` borra las `sisoc/*` que ya no sirven y
la cache de build de mas de 3 dias. Conserva:

- las imagenes que usa algun contenedor, aunque este detenido (el deploy
  selectivo deja servicios con imagenes de un SHA anterior);
- las de la revision desplegada y la anterior.

No toca volumenes, contenedores ni imagenes que no sean `sisoc/*`. Si el deploy
falla, no limpia. Si la limpieza falla, el deploy queda verificado igual, con un
warning en el log y en el Summary. Un rollback que necesite una imagen borrada
la reconstruye.

## Fallas frecuentes

| Sintoma | Causa probable | Accion |
| --- | --- | --- |
| El job queda en cola | Runner offline o label incorrecto | Revisar `svc.sh status`, conectividad VPN/local y labels del runner |
| Falla `APP_ROOT no esta configurado` | Falta variable del Environment | Definir `APP_ROOT` en `qa`, `homologacion` o `production` |
| Falla por branch esperada | Checkout local en branch equivocada | Corregir branch en el servidor o revisar el mapping del entorno |
| `El checkout tiene cambios tracked` | Una restauracion anterior se interrumpio o hubo cambios manuales | No se tocó Docker; seguir [checkout con cambios](#checkout-con-cambios-despues-de-un-fallo) |
| `Fallo antes del corte` | Falló un build u otro paso previo | La versión activa no cambió; revisar el primer error del log antes de reintentar |
| Falla `merge --ff-only` o SHA esperado | El checkout o la rama avanzaron fuera del evento | No se bajó Docker; revisar el SHA vigente y reintentar desde el job actual |
| Falla `Origin inesperado para SISOC-Mobile` | El checkout apunta a otro repositorio | Verificar el remote; no forzar el deploy ni aceptar una URL no documentada |
| PR descendente queda abierto | Hay conflicto o GitHub rechazo el merge | Resolver por PR en la rama afectada; el deploy queda correctamente bloqueado |
| Tag estable bloqueado | Ya existe `AAAA.MM.DD-stable` con otro SHA | No sobrescribirlo; decidir explícitamente el tag/baseline antes de promover |
| Falla Docker | Usuario sin grupo `docker` o daemon detenido | Revisar `id`, `systemctl status docker` y `docker compose version` |

### Nginx por entorno

El deploy no compara, instala ni recarga Nginx; las referencias versionadas no acreditan la configuración efectiva del servidor.
