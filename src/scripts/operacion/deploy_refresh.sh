#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_NAME="$(basename "$0")"
ROOT_DIR="${SISOC_ROOT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)}"
ROOT_DIR="${SISOC_ROOT_DIR:-$ROOT_DIR}"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env}"
DRY_RUN=0
ASSUME_YES=0
INCLUDE_VOLUMES=0
ALLOW_DIRTY=0
ALLOW_BRANCH_MISMATCH=0
SKIP_PULL=0
WITH_MOBILE=0
WITHOUT_MOBILE=0
MOBILE_DIR=""
MOBILE_SCRIPT=""
MOBILE_HTTPS_REMOTE="https://github.com/secretarianaf/Espacios-Comunitarios.git"
EXPECTED_REVISION=""
DIFF_BASE=""

# Internal handshake with deploy_verified.sh; never infer phase from exit codes.
# precut: the running stack and the database are untouched.
# cut: a step that changes the running stack or its data already started.
record_runtime_phase() {
  if [[ "$DRY_RUN" -eq 0 && -n "${SISOC_DEPLOY_PHASE_FILE:-}" ]]; then
    printf '%s' "$1" > "$SISOC_DEPLOY_PHASE_FILE"
  fi
}

usage() {
  cat <<'USAGE'
Uso:
  bash src/scripts/operacion/deploy_refresh.sh [opciones]

Objetivo:
  Baja Docker Compose, actualiza la branch actual con git pull --ff-only
  y vuelve a levantar el stack segun ENVIRONMENT en .env.

Opciones:
  --dry-run                 Muestra los comandos sin ejecutarlos.
  --yes                     No pide confirmacion interactiva.
  --volumes                 Agrega --volumes al docker compose down.
                            Cuidado: en dev puede borrar la DB local.
  --allow-dirty             Permite pull con cambios tracked locales.
  --allow-branch-mismatch   No bloquea si la branch actual no coincide
                            con la esperada para ENVIRONMENT.
  --skip-pull               No ejecuta git fetch/pull; solo reinicia Docker.
  --expected-revision SHA   Exige que la revision a desplegar sea exactamente SHA.
  --diff-base SHA           Revision que corre hoy: con ella se decide que
                            servicios desplegar (deploy_targets.py). Sin
                            ella, el despliegue es completo.
                            Si origin o HEAD ya avanzaron, bloquea antes de bajar Docker.
  --with-mobile             Tambien despliega SISOC-Mobile.
  --without-mobile          Solo backend; las PWA se coordinan por separado.
  --mobile-dir PATH         Ruta del checkout SISOC-Mobile.
                            Default: ../SISOC-Mobile desde la raiz de SISOC.
                            Ejecuta scripts/operacion/deploy_refresh.sh de ese repo.
                            SISOC-Mobile debe estar en branch main.
                            Requiere acceso autenticado al repositorio privado.
  -h, --help                Muestra esta ayuda.

Variables:
  DEPLOY_BUILD_PARALLELISM  Imagenes que se construyen a la vez (entorno o .env).
                            0 = sin limite. Default: 1 en homologacion y
                            produccion, 0 en el resto.

Mapeo por entorno:
  ENVIRONMENT=dev|local|development -> docker-compose.yml
  ENVIRONMENT=qa                    -> docker/compose/docker-compose.deploy.yml
  ENVIRONMENT=homologacion|hml|staging
                                  -> docker/compose/docker-compose.deploy.yml + docker/compose/docker-compose.produccion.yml
                                     + docker/compose/docker-compose.hml-runtime.yml + SISOC-Mobile
  Solo HML: prepara ACL con backup privado antes del arranque; procesos UID10001:GID1016.
  ENVIRONMENT=prd|prod|production   -> docker/compose/docker-compose.deploy.yml + docker/compose/docker-compose.produccion.yml
USAGE
}

log() {
  printf '[%s] %s\n' "$SCRIPT_NAME" "$*"
}

fail() {
  printf '[%s] ERROR: %s\n' "$SCRIPT_NAME" "$*" >&2
  exit 1
}

run() {
  printf '+'
  printf ' %q' "$@"
  printf '\n'

  if [[ "$DRY_RUN" -eq 1 ]]; then
    return 0
  fi

  "$@"
}

fetch_root_with_retry() {
  local attempts=3
  local attempt

  for ((attempt = 1; attempt <= attempts; attempt++)); do
    if run git -C "$ROOT_DIR" fetch origin --prune; then
      return 0
    fi

    if ((attempt < attempts)); then
      log "git fetch fallo ($attempt/$attempts); reintentando en 5 segundos."
      sleep 5
    fi
  done

  fail "No se pudo actualizar origin/$CURRENT_BRANCH luego de $attempts intentos."
}

read_env_value() {
  local key="$1"
  local line value

  line="$(
    grep -E "^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*=" "$ENV_FILE" \
      | tail -n 1 \
      || true
  )"

  [[ -n "$line" ]] || return 1

  value="${line#*=}"
  value="${value%%#*}"
  value="${value//$'\r'/}"
  value="${value#"${value%%[![:space:]]*}"}"
  value="${value%"${value##*[![:space:]]}"}"
  value="${value%\"}"
  value="${value#\"}"
  value="${value%\'}"
  value="${value#\'}"

  printf '%s' "$value"
}

require_file() {
  local path="$1"
  [[ -f "$path" ]] || fail "No existe $path"
}

confirm() {
  local prompt="$1"

  if [[ "$ASSUME_YES" -eq 1 || "$DRY_RUN" -eq 1 ]]; then
    return 0
  fi

  read -r -p "$prompt [y/N] " answer
  case "$answer" in
    y|Y|yes|YES|si|SI) return 0 ;;
    *) fail "Operacion cancelada por el usuario." ;;
  esac
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --dry-run) DRY_RUN=1 ;;
      --yes) ASSUME_YES=1 ;;
      --volumes) INCLUDE_VOLUMES=1 ;;
      --allow-dirty) ALLOW_DIRTY=1 ;;
      --allow-branch-mismatch) ALLOW_BRANCH_MISMATCH=1 ;;
      --skip-pull) SKIP_PULL=1 ;;
      --expected-revision)
        shift
        [[ $# -gt 0 ]] || fail "--expected-revision requiere un SHA."
        EXPECTED_REVISION="$1"
        ;;
      --diff-base)
        shift
        [[ $# -gt 0 ]] || fail "--diff-base requiere un SHA."
        DIFF_BASE="$1"
        ;;
      --with-mobile) WITH_MOBILE=1 ;;
      --without-mobile) WITHOUT_MOBILE=1 ;;
      --mobile-dir)
        shift
        [[ $# -gt 0 ]] || fail "--mobile-dir requiere una ruta."
        MOBILE_DIR="$1"
        WITH_MOBILE=1
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        fail "Opcion no reconocida: $1"
        ;;
    esac
    shift
  done
}

ensure_clean_branch() {
  local repo_dir="$1"
  local expected_branch="${2:-}"
  local branch_var_name="$3"
  local label="$4"
  local branch

  git -C "$repo_dir" rev-parse --is-inside-work-tree >/dev/null 2>&1 \
    || fail "$label no parece ser un repositorio git: $repo_dir"

  branch="$(git -C "$repo_dir" branch --show-current)"
  [[ -n "$branch" ]] || fail "$label esta en detached HEAD; no puedo hacer pull seguro."

  if [[ -n "$expected_branch" && "$ALLOW_BRANCH_MISMATCH" -eq 0 && "$branch" != "$expected_branch" ]]; then
    fail "$label espera branch '$expected_branch', pero la branch actual es '$branch'. Usa --allow-branch-mismatch si esto es intencional."
  fi

  if [[ "$ALLOW_DIRTY" -eq 0 ]]; then
    if ! git -C "$repo_dir" diff --quiet -- \
      || ! git -C "$repo_dir" diff --cached --quiet --; then
      fail "$label tiene cambios tracked locales. Commit/stash o usa --allow-dirty."
    fi
  fi

  printf -v "$branch_var_name" '%s' "$branch"
}

normalize_mobile_origin() {
  local current_remote

  [[ "$WITH_MOBILE" -eq 1 && "$SKIP_PULL" -eq 0 ]] || return 0

  current_remote="$(git -C "$MOBILE_DIR" remote get-url origin 2>/dev/null)" \
    || fail "SISOC-Mobile no tiene remote origin configurado."

  case "$current_remote" in
    "$MOBILE_HTTPS_REMOTE"|git@github.com:secretarianaf/Espacios-Comunitarios.git|ssh://git@github.com/secretarianaf/Espacios-Comunitarios.git)
      return 0
      ;;
    https://github.com/dsocial118/Espacios-Comunitarios.git|git@github.com:dsocial118/Espacios-Comunitarios.git|ssh://git@github.com/dsocial118/Espacios-Comunitarios.git|https://github.com/dsocial118/SISOC-Mobile.git|https://github.com/dsocial118/SISOC-Mobile|git@github.com:dsocial118/SISOC-Mobile.git|ssh://git@github.com/dsocial118/SISOC-Mobile.git)
      log "Origin anterior de Espacios Comunitarios aceptado por compatibilidad; actualizar durante el aprovisionamiento."
      ;;
    *)
      fail "Origin inesperado para SISOC-Mobile; revisar origin sin copiar credenciales al log."
      ;;
  esac
}

validate_expected_revision() {
  local actual_revision source

  [[ -z "$EXPECTED_REVISION" ]] && return 0
  [[ "$EXPECTED_REVISION" =~ ^[0-9a-f]{40}$ ]] \
    || fail "--expected-revision debe ser un SHA completo de 40 caracteres hexadecimales."

  if [[ "$SKIP_PULL" -eq 0 ]]; then
    source="origin/$CURRENT_BRANCH"
  else
    source="HEAD"
  fi

  actual_revision="$(git -C "$ROOT_DIR" rev-parse "$source")" \
    || fail "No pude resolver la revision $source para validar el deploy."
  [[ "$actual_revision" == "$EXPECTED_REVISION" ]] \
    || fail "La revision esperada $EXPECTED_REVISION ya no coincide con $source ($actual_revision); no se baja Docker."
  log "revision_verificada=$actual_revision"
}

compose_for_environment() {
  local environment="$1"

  COMPOSE_FILES=()
  EXPECTED_BRANCH=""

  case "$environment" in
    dev|local|development)
      COMPOSE_FILES=("docker-compose.yml")
      EXPECTED_BRANCH="${DEV_BRANCH:-development}"
      ;;
    qa)
      COMPOSE_FILES=("docker/compose/docker-compose.deploy.yml")
      EXPECTED_BRANCH="${QA_BRANCH:-development}"
      ;;
    homologacion|hml|staging)
      COMPOSE_FILES=("docker/compose/docker-compose.deploy.yml" "docker/compose/docker-compose.produccion.yml")
      EXPECTED_BRANCH="${HOMOLOGACION_BRANCH:-homologacion}"
      WITH_MOBILE=1
      ;;
    prd|prod|production|produccion)
      COMPOSE_FILES=("docker/compose/docker-compose.deploy.yml" "docker/compose/docker-compose.produccion.yml")
      EXPECTED_BRANCH="${PROD_BRANCH:-main}"
      ;;
    *)
      fail "ENVIRONMENT='$environment' no esta soportado."
      ;;
  esac

  COMPOSE_FILES+=("docker/compose/docker-compose.celery.yml")
  case "$environment" in
    homologacion|hml|staging) COMPOSE_FILES+=("docker/compose/docker-compose.hml-runtime.yml") ;;
  esac
}

configure_compose_command() {
  COMPOSE_CMD=(docker compose)
  for file in "${COMPOSE_FILES[@]}"; do
    require_file "$ROOT_DIR/$file"
    COMPOSE_CMD+=(-f "$ROOT_DIR/$file")
  done
}

configure_mobile() {
  [[ "$WITH_MOBILE" -eq 1 ]] || return 0

  if [[ -z "$MOBILE_DIR" ]]; then
    MOBILE_DIR="$ROOT_DIR/../SISOC-Mobile"
  fi

  MOBILE_DIR="$(cd "$MOBILE_DIR" 2>/dev/null && pwd)" \
    || fail "No existe el directorio SISOC-Mobile esperado: $MOBILE_DIR"

  MOBILE_SCRIPT="$MOBILE_DIR/scripts/operacion/deploy_refresh.sh"
  require_file "$MOBILE_SCRIPT"

  MOBILE_ARGS=()
  [[ "$DRY_RUN" -eq 1 ]] && MOBILE_ARGS+=(--dry-run)
  [[ "$ASSUME_YES" -eq 1 ]] && MOBILE_ARGS+=(--yes)
  [[ "$ALLOW_DIRTY" -eq 1 ]] && MOBILE_ARGS+=(--allow-dirty)
  [[ "$ALLOW_BRANCH_MISMATCH" -eq 1 ]] && MOBILE_ARGS+=(--allow-branch-mismatch)
  MOBILE_ARGS+=(--skip-pull)

  ensure_clean_branch "$MOBILE_DIR" "${MOBILE_BRANCH:-main}" MOBILE_BRANCH "SISOC-Mobile"
  normalize_mobile_origin
  if [[ "$SKIP_PULL" -eq 0 ]]; then
    # Fallar por autenticacion antes de interrumpir el backend.
    run env GIT_TERMINAL_PROMPT=0 git -C "$MOBILE_DIR" fetch origin --no-tags main
  fi
  if [[ "$DRY_RUN" -eq 0 && "$SKIP_PULL" -eq 0 ]]; then
    MOBILE_REVISION="$(git -C "$MOBILE_DIR" rev-parse 'FETCH_HEAD^{commit}')"
    git -C "$MOBILE_DIR" merge-base --is-ancestor HEAD "$MOBILE_REVISION" \
      || fail "Espacios Comunitarios no permite fast-forward."
  fi
}

# Cuantas imagenes se construyen a la vez. Compose construye todo en paralelo
# y su limite propio depende de la version de Buildx; por eso se construye
# por lotes. Un build interrumpido en produccion (#3091) quedo resuelto con
# builds secuenciales: es el default de HML y PRD.
configure_build_parallelism() {
  local environment="$1"
  BUILD_PARALLELISM="${DEPLOY_BUILD_PARALLELISM:-$(read_env_value DEPLOY_BUILD_PARALLELISM || true)}"
  if [[ -z "$BUILD_PARALLELISM" ]]; then
    case "$environment" in
      homologacion|hml|staging|prd|prod|production|produccion) BUILD_PARALLELISM=1 ;;
      *) BUILD_PARALLELISM=0 ;;
    esac
  fi
  [[ "$BUILD_PARALLELISM" =~ ^[0-9]+$ ]] \
    || fail "DEPLOY_BUILD_PARALLELISM debe ser un entero (0 = sin limite)."
  # Base 10: "08" no es un octal invalido.
  BUILD_PARALLELISM=$((10#$BUILD_PARALLELISM))
  if [[ "$BUILD_PARALLELISM" -eq 0 ]]; then
    log "build_parallelism=sin limite"
  else
    log "build_parallelism=$BUILD_PARALLELISM"
  fi
}

build_failed() {
  local status="$1"
  shift
  printf '[%s] ERROR: Fallo el build (%s) con codigo %s, antes del corte: los servicios en ejecucion y la base no cambiaron.\n' \
    "$SCRIPT_NAME" "$*" "$status" >&2
  exit "$status"
}

# build_images COMPOSE... -- [SERVICIO...]: sin servicios construye los del
# compose (los mismos que "compose build" sin argumentos).
build_images() {
  local -a compose=() services=()
  while [[ $# -gt 0 && "$1" != -- ]]; do
    compose+=("$1")
    shift
  done
  [[ $# -gt 0 ]] && shift
  services=("$@")

  local status=0
  if [[ "$BUILD_PARALLELISM" -eq 0 ]]; then
    run "${compose[@]}" build "${services[@]}" || build_failed "$?" "${services[*]:-todos}"
    return 0
  fi
  if [[ "${#services[@]}" -eq 0 ]]; then
    local listed
    listed="$("${compose[@]}" config --services)" \
      || fail "No se pudieron listar los servicios a construir; no se bajo Docker."
    read -r -d '' -a services <<< "$listed" || true
    [[ "${#services[@]}" -gt 0 ]] \
      || fail "Compose no devolvio servicios a construir; no se bajo Docker."
  fi
  local index
  for ((index = 0; index < ${#services[@]}; index += BUILD_PARALLELISM)); do
    local -a batch=("${services[@]:index:BUILD_PARALLELISM}")
    run "${compose[@]}" build "${batch[@]}" || {
      status=$?
      build_failed "$status" "${batch[*]}"
    }
  done
}

# Mueve los documentos de intervenciones CDI a media/cdi/documentacion/ con el
# migrador (grafo completo, necesario para comprobar el uso de Comedores). El
# comando es idempotente y no destructivo (copia, verifica SHA-256, actualiza la
# fila y borra el original solo si nadie lo usa), asi que corre en cada deploy.
# Una excepcion o un exit distinto de 0 falla el deploy; CONFLICTO, PENDIENTE,
# FALTANTE, OMITIDO y EN USO no lo fallan: se listan para revision humana.
mover_documentacion_cdi() {
  local -a compose=("$@")
  local -a cmd=("${compose[@]}" --profile migrate run --rm -T migrator
    python manage.py mover_documentacion_cdi --aplicar)
  if [[ "$DRY_RUN" -eq 1 ]]; then
    run "${cmd[@]}"
    return 0
  fi
  local salida revisar
  salida="$(mktemp)"
  printf '+'
  printf ' %q' "${cmd[@]}"
  printf '
'
  if ! "${cmd[@]}" 2>&1 | tee "$salida"; then
    rm -f "$salida"
    fail "mover_documentacion_cdi fallo: el deploy se detiene (el comando es reanudable)."
  fi
  revisar="$(grep -E '^(CONFLICTO|PENDIENTE|FALTANTE|OMITIDO|EN USO)' "$salida" || true)"
  rm -f "$salida"
  if [[ -n "$revisar" ]]; then
    log "REVISAR-CDI: hay archivos de CDI que requieren revision humana:"
    printf '%s
' "$revisar" | sed 's/^/[REVISAR-CDI] /'
  else
    log "mover_documentacion_cdi sin pendientes de revision."
  fi
}

main() {
  parse_args "$@"

  require_file "$ENV_FILE"

  ENVIRONMENT="$(read_env_value ENVIRONMENT || true)"
  [[ -n "${ENVIRONMENT:-}" ]] || fail "No pude leer ENVIRONMENT desde $ENV_FILE"
  ENVIRONMENT="$(printf '%s' "$ENVIRONMENT" | tr '[:upper:]' '[:lower:]')"

  compose_for_environment "$ENVIRONMENT"
  configure_build_parallelism "$ENVIRONMENT"
  record_runtime_phase precut
  [[ "$WITHOUT_MOBILE" -eq 1 ]] && WITH_MOBILE=0
  ensure_clean_branch "$ROOT_DIR" "$EXPECTED_BRANCH" CURRENT_BRANCH "SISOC"
  configure_mobile

  log "root=$ROOT_DIR"
  log "environment=$ENVIRONMENT"
  log "branch=$CURRENT_BRANCH"
  [[ -n "$EXPECTED_REVISION" ]] && log "expected_revision=$EXPECTED_REVISION"
  log "compose_files=${COMPOSE_FILES[*]}"
  if [[ "$WITH_MOBILE" -eq 1 ]]; then
    log "mobile_root=$MOBILE_DIR"
    log "mobile_branch=$MOBILE_BRANCH"
    log "mobile_script=$MOBILE_SCRIPT"
  fi

  if [[ "$INCLUDE_VOLUMES" -eq 1 ]]; then
    confirm "Vas a ejecutar docker compose down --volumes. Esto puede borrar datos persistentes de los stacks. Continuar?"
    DOWN_ARGS=(down --remove-orphans --volumes)
  else
    DOWN_ARGS=(down --remove-orphans)
  fi

  if [[ "$SKIP_PULL" -eq 0 ]]; then
    fetch_root_with_retry
  fi

  validate_expected_revision

  if [[ "$SKIP_PULL" -eq 0 ]]; then
    run git -C "$ROOT_DIR" merge --ff-only "origin/$CURRENT_BRANCH"
  fi

  if [[ -n "$EXPECTED_REVISION" ]]; then
    deployed_revision="$(git -C "$ROOT_DIR" rev-parse HEAD)" \
      || fail "No pude resolver la revision desplegada."
    [[ "$deployed_revision" == "$EXPECTED_REVISION" ]] \
      || fail "La revision desplegada $deployed_revision no coincide con $EXPECTED_REVISION."
  fi

  # Los archivos Compose pueden ser introducidos por la revision a desplegar.
  # Validarlos despues del fast-forward evita bloquear un checkout anterior.
  configure_compose_command

  deployed_revision="$(git -C "$ROOT_DIR" rev-parse HEAD)" \
    || fail "No pude resolver la revision a desplegar."
  export VPSL_IMAGE_TAG="sisoc/front-vpsl:$deployed_revision"
  export INET_IMAGE_TAG="sisoc/front-inet:$deployed_revision"
  export VITE_RELEASE_SHA="$deployed_revision"
  # Tag de las imágenes con código (core, backends, migrador): una por SHA.
  export SISOC_RELEASE_SHA="$deployed_revision"

  run "${COMPOSE_CMD[@]}" --project-directory "$ROOT_DIR" config -q

  # Qué desplegar: completo, solo algunos servicios o nada (deploy_targets.py).
  MODO=completo
  SERVICIOS=""
  MIGRAR=1
  if [[ -n "$DIFF_BASE" ]]; then
    eval "$(python3 "$ROOT_DIR/src/scripts/operacion/deploy_targets.py" "$DIFF_BASE" "$deployed_revision")"
  fi
  log "plan=$MODO servicios='${SERVICIOS}' migrar=$MIGRAR"
  local -a compose=("${COMPOSE_CMD[@]}" --project-directory "$ROOT_DIR")
  # @core: imagen del portal y worker de importación con grafo completo.
  # Si no se pueden resolver, no se arriesga un deploy parcial.
  if [[ " $SERVICIOS " == *" @core "* ]]; then
    local core_services=""
    core_services="$("${compose[@]}" config --format json | python3 "$ROOT_DIR/src/scripts/operacion/deploy_targets.py" --servicios-core)" || core_services=""
    if [[ -z "$core_services" ]]; then
      log "No se pudieron resolver los servicios del core: deploy completo."
      MODO=completo
    else
      SERVICIOS="$(echo " $SERVICIOS " | sed "s/ @core / $core_services /")"
      log "servicios del core: $core_services"
    fi
  fi
  local -a servicios=()
  read -r -a servicios <<< "$SERVICIOS"
  if [[ "$MODO" == selectivo ]]; then
    local servicios_presentes=""
    if servicios_presentes="$("${compose[@]}" config --format json | python3 "$ROOT_DIR/src/scripts/operacion/deploy_targets.py" --servicios-presentes "${servicios[@]}")"; then
      read -r -a servicios <<< "$servicios_presentes"
      log "servicios presentes del plan: $servicios_presentes"
      if [[ "${#servicios[@]}" -eq 0 ]]; then
        MODO=ninguno
      fi
    else
      log "No se pudieron resolver los servicios seleccionados: deploy completo."
      MODO=completo
    fi
  fi

  local -a runtime_setup=()
  case "$ENVIRONMENT" in
    homologacion|hml|staging)
      runtime_setup=("${compose[@]}" --profile hml-runtime run --rm --no-deps runtime_permissions)
      if [[ "$MODO" != ninguno ]]; then
        build_images "${compose[@]}" --profile hml-runtime -- runtime_permissions
        # Prepare private backup and ACLs while the previous services still run.
        # Repeat after migrations, which may create files under another identity.
        run "${runtime_setup[@]}"
      fi
      ;;
  esac
  case "$MODO" in
    ninguno)
      log "Sin servicios que desplegar en este rango."
      ;;
    selectivo)
      # Solo se reconstruyen y recrean los servicios afectados: el resto sigue
      # corriendo con su imagen anterior.
      build_images "${compose[@]}" -- "${servicios[@]}"
      # El migrador se construye siempre: tambien lo usa el movimiento de
      # documentos CDI, que corre en cada deploy aunque no haya migraciones.
      build_images "${compose[@]}" --profile migrate -- migrator
      # Desde aca cambian la base o los archivos en uso.
      record_runtime_phase cut
      if [[ "$MIGRAR" -eq 1 ]]; then
        run "${compose[@]}" --profile migrate run --rm migrator
      fi
      mover_documentacion_cdi "${compose[@]}"
      if [[ "${#runtime_setup[@]}" -gt 0 ]]; then run "${runtime_setup[@]}"; fi
      run "${compose[@]}" up -d --no-deps "${servicios[@]}"
      ;;
    completo)
      # Construir todo antes de detener los servicios anteriores.
      build_images "${compose[@]}" --
      build_images "${compose[@]}" --profile migrate -- migrator
      record_runtime_phase cut
      run "${compose[@]}" "${DOWN_ARGS[@]}"
      run "${compose[@]}" --profile migrate run --rm migrator
      mover_documentacion_cdi "${compose[@]}"
      if [[ "${#runtime_setup[@]}" -gt 0 ]]; then run "${runtime_setup[@]}"; fi
      run "${compose[@]}" up -d
      ;;
    *)
      fail "Plan de deploy desconocido: $MODO"
      ;;
  esac

  run "${COMPOSE_CMD[@]}" --project-directory "$ROOT_DIR" ps

  if [[ "$WITH_MOBILE" -eq 1 ]]; then
    if [[ "$SKIP_PULL" -eq 0 ]]; then
      run git -C "$MOBILE_DIR" merge --ff-only "${MOBILE_REVISION:-FETCH_HEAD}"
    fi
    run bash "$MOBILE_SCRIPT" "${MOBILE_ARGS[@]}"
  fi

  log "deployed_revision=$(git -C "$ROOT_DIR" rev-parse HEAD)"
  log "Deploy refresh finalizado."
}

main "$@"
