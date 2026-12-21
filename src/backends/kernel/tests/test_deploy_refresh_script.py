import json
import os
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[4]
DEPLOY_SCRIPT = REPO_ROOT / "src" / "scripts" / "operacion" / "deploy_refresh.sh"
HTTPS_MOBILE_REMOTE = "https://github.com/dsocial118/SISOC-Mobile.git"
EXPECTED_REVISION = "a" * 40


pytestmark = pytest.mark.skipif(
    os.name == "nt",
    reason="deploy_refresh.sh se prueba en un host Bash/Linux (WSL o CI)",
)


def _mobile_checkout(tmp_path: Path, remote: str) -> Path:
    checkout = tmp_path / "SISOC-Mobile"
    checkout.mkdir()
    (checkout / ".branch").write_text("main\n", encoding="utf-8")
    (checkout / ".origin").write_text(f"{remote}\n", encoding="utf-8")

    script = checkout / "scripts" / "operacion" / "deploy_refresh.sh"
    script.parent.mkdir(parents=True)
    script.write_bytes(b"#!/usr/bin/env bash\nexit 0\n")
    return checkout


def _backend_checkout(tmp_path: Path, *, include_celery: bool = True) -> Path:
    checkout = tmp_path / "SISOC"
    checkout.mkdir()
    (checkout / ".branch").write_text("development\n", encoding="utf-8")

    script = checkout / "src" / "scripts" / "operacion" / "deploy_refresh.sh"
    script.parent.mkdir(parents=True)
    script.write_bytes(DEPLOY_SCRIPT.read_bytes().replace(b"\r\n", b"\n"))
    compose = checkout / "docker" / "compose"
    compose.mkdir(parents=True)
    (compose / "docker-compose.produccion.yml").write_text(
        "services: {}\n", encoding="utf-8"
    )
    (compose / "docker-compose.hml-runtime.yml").write_text(
        "services: {}\n", encoding="utf-8"
    )
    if include_celery:
        (compose / "docker-compose.celery.yml").write_text(
            "services: {}\n", encoding="utf-8"
        )
    (compose / "docker-compose.deploy.yml").write_text(
        "services: {}\n",
        encoding="utf-8",
    )
    return checkout


def _fake_git(fake_bin: Path) -> None:
    git = fake_bin / "git"
    git.write_text(
        """#!/usr/bin/env bash
set -euo pipefail

[[ "$1" == "-C" ]]
repo="$2"
shift 2

case "$1 ${2:-} ${3:-}" in
  "rev-parse --is-inside-work-tree ") exit 0 ;;
  "branch --show-current ") cat "$repo/.branch" ;;
  "remote get-url origin") cat "$repo/.origin" ;;
  "remote set-url origin") printf '%s\\n' "$4" > "$repo/.origin" ;;
  "fetch origin --prune")
    if [[ "${FAKE_ROOT_FETCH_FAIL_ONCE:-0}" == "1" && ! -f "$repo/.fetch-failed-once" ]]; then
      touch "$repo/.fetch-failed-once"
      exit 128
    fi
    exit 0
    ;;
  "fetch origin --no-tags") exit "${FAKE_FETCH_ERROR:-0}" ;;
  "rev-parse FETCH_HEAD^{commit} ") printf '%s\\n' aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa ;;
  "merge-base --is-ancestor HEAD") exit 0 ;;
  "merge --ff-only aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa") exit 0 ;;
  "rev-parse origin/development ") printf '%s\\n' "${FAKE_ORIGIN_SHA:-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}" ;;
  "rev-parse HEAD ") printf '%s\\n' "${FAKE_HEAD_SHA:-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}" ;;
  "merge --ff-only origin/development")
    if [[ "${FAKE_CREATE_CELERY_ON_MERGE:-0}" == "1" ]]; then
      printf 'services: {}\n' > "$repo/docker/compose/docker-compose.celery.yml"
    fi
    exit 0
    ;;
  "diff --name-only "*) cat "$repo/.diff" ;;
  *) printf 'git falso: comando inesperado: %s\\n' "$*" >&2; exit 2 ;;
esac
""",
        encoding="utf-8",
    )
    git.chmod(0o755)


def _run_deploy(
    tmp_path: Path,
    mobile_checkout: Path,
    *,
    dry_run: bool = True,
    expected_revision: str | None = None,
    origin_revision: str | None = None,
    backend_only: bool = False,
    backend_has_celery: bool = True,
    environment: str = "qa",
    create_celery_on_merge: bool = False,
    fail_runtime_preflight: bool = False,
    extra_env: dict[str, str] | None = None,
) -> subprocess.CompletedProcess[str]:
    backend_checkout = _backend_checkout(tmp_path, include_celery=backend_has_celery)
    env_file = tmp_path / ".env"
    env_file.write_text(f"ENVIRONMENT={environment}\n", encoding="utf-8")
    fake_bin = tmp_path / "bin"
    fake_bin.mkdir()
    _fake_git(fake_bin)
    docker = fake_bin / "docker"
    docker.write_text(
        "#!/usr/bin/env bash\n"
        'if [[ "${FAIL_RUNTIME_PREFLIGHT:-0}" == 1 && "$*" == *"run --rm --no-deps runtime_permissions"* ]]; then exit 73; fi\n'
        'if [[ "$*" == *"config --services"* ]]; then printf "%s\\n" ${FAKE_SERVICES:-django}; exit 0; fi\n'
        'if [[ -n "${FAIL_BUILD_SERVICE:-}" && ( "$*" == *" build "*"$FAIL_BUILD_SERVICE"* || "$*" == *" build" ) ]]; then exit 137; fi\n'
        "exit 0\n",
        encoding="utf-8",
    )
    docker.chmod(0o755)
    env = os.environ.copy()
    env.pop("DEPLOY_BUILD_PARALLELISM", None)
    env["ENV_FILE"] = str(env_file)
    env["SISOC_DEPLOY_PHASE_FILE"] = str(tmp_path / "phase")
    env["FAIL_RUNTIME_PREFLIGHT"] = "1" if fail_runtime_preflight else "0"
    env["PATH"] = f"{fake_bin}{os.pathsep}{env['PATH']}"
    env.update(extra_env or {})
    args = [
        "bash",
        str(backend_checkout / "src" / "scripts" / "operacion" / "deploy_refresh.sh"),
    ]
    if origin_revision:
        env["FAKE_ORIGIN_SHA"] = origin_revision
    if create_celery_on_merge:
        env["FAKE_CREATE_CELERY_ON_MERGE"] = "1"
    if dry_run:
        args.append("--dry-run")
    if backend_only:
        args.append("--without-mobile")
    if expected_revision:
        args.extend(["--expected-revision", expected_revision])
    args.extend(
        [
            "--yes",
            "--allow-dirty",
            "--allow-branch-mismatch",
            "--with-mobile",
            "--mobile-dir",
            str(mobile_checkout),
        ]
    )

    return subprocess.run(
        args,
        cwd=backend_checkout,
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )


def test_mobile_ssh_origin_conserva_autenticacion(tmp_path):
    checkout = _mobile_checkout(
        tmp_path,
        "git@github.com:secretarianaf/Espacios-Comunitarios.git",
    )

    result = _run_deploy(tmp_path, checkout, dry_run=False)

    assert result.returncode == 0, result.stderr
    assert "remote set-url" not in result.stdout
    assert (checkout / ".origin").read_text(encoding="utf-8").strip() == (
        "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )


def test_mobile_origin_transferido_se_acepta_temporalmente(tmp_path):
    checkout = _mobile_checkout(
        tmp_path,
        "git@github.com:dsocial118/Espacios-Comunitarios.git",
    )

    result = _run_deploy(tmp_path, checkout, dry_run=False)

    assert result.returncode == 0, result.stderr
    assert "aceptado por compatibilidad" in result.stdout


def test_mobile_fetch_fallido_bloquea_backend(tmp_path, monkeypatch):
    checkout = _mobile_checkout(tmp_path, HTTPS_MOBILE_REMOTE)
    monkeypatch.setenv("FAKE_FETCH_ERROR", "1")
    result = _run_deploy(tmp_path, checkout, dry_run=False)
    assert result.returncode != 0
    assert "docker compose" not in result.stdout


def test_fetch_backend_reintenta_un_corte_transitorio_antes_de_desplegar(
    tmp_path, monkeypatch
):
    checkout = _mobile_checkout(tmp_path, HTTPS_MOBILE_REMOTE)
    monkeypatch.setenv("FAKE_ROOT_FETCH_FAIL_ONCE", "1")

    result = _run_deploy(
        tmp_path,
        checkout,
        dry_run=False,
        expected_revision=EXPECTED_REVISION,
        backend_only=True,
    )

    assert result.returncode == 0, result.stderr
    assert "git fetch fallo (1/3); reintentando" in result.stdout
    assert result.stdout.count("fetch origin --prune") == 2


def test_backend_only_no_inspecciona_mobile(tmp_path):
    result = _run_deploy(tmp_path, tmp_path / "mobile-inexistente", backend_only=True)
    assert result.returncode == 0, result.stderr
    assert "fetch origin --no-tags main" not in result.stdout


def test_mobile_https_origin_no_necesita_cambio(tmp_path):
    checkout = _mobile_checkout(tmp_path, HTTPS_MOBILE_REMOTE)

    result = _run_deploy(tmp_path, checkout)

    assert result.returncode == 0, result.stderr
    assert "remote set-url origin" not in result.stdout


def test_mobile_origin_desconocido_bloquea_antes_de_docker(tmp_path):
    checkout = _mobile_checkout(tmp_path, "https://example.com/otro/mobile.git")

    result = _run_deploy(tmp_path, checkout)

    assert result.returncode != 0
    assert "Origin inesperado para SISOC-Mobile" in result.stderr
    assert "docker compose" not in result.stdout


def test_revision_esperada_desactualizada_bloquea_antes_de_docker(tmp_path):
    """No deja que un runner despliegue una revision distinta del evento."""

    checkout = _mobile_checkout(tmp_path, HTTPS_MOBILE_REMOTE)

    result = _run_deploy(
        tmp_path,
        checkout,
        expected_revision=EXPECTED_REVISION,
        origin_revision="b" * 40,
    )

    assert result.returncode != 0
    assert "La revision esperada" in result.stderr
    assert "docker compose" not in result.stdout


def test_revision_esperada_valida_se_registra_en_el_deploy(tmp_path):
    """Con el SHA esperado, el flujo conserva la trazabilidad de la revision."""

    checkout = _mobile_checkout(tmp_path, HTTPS_MOBILE_REMOTE)

    result = _run_deploy(
        tmp_path,
        checkout,
        expected_revision=EXPECTED_REVISION,
    )

    assert result.returncode == 0, result.stderr
    assert f"revision_verificada={EXPECTED_REVISION}" in result.stdout
    assert f"deployed_revision={EXPECTED_REVISION}" in result.stdout


def test_checkout_viejo_actualiza_antes_de_exigir_compose_celery(tmp_path):
    """Permite incorporar un compose nuevo sin interrumpir el deploy de HML."""

    checkout = _mobile_checkout(tmp_path, HTTPS_MOBILE_REMOTE)

    result = _run_deploy(
        tmp_path,
        checkout,
        dry_run=False,
        backend_only=True,
        backend_has_celery=False,
        create_celery_on_merge=True,
    )

    assert result.returncode == 0, result.stderr
    assert result.stdout.index(
        "merge --ff-only origin/development"
    ) < result.stdout.index("docker compose -f")


CORE_COMPOSE_JSON = json.dumps(
    {
        "services": {
            "django": {"image": "sisoc/core:" + EXPECTED_REVISION},
            "ocr_worker": {"image": "sisoc/backend-ocr:" + EXPECTED_REVISION},
            "backend_pas": {"image": "sisoc/backend-pas:" + EXPECTED_REVISION},
        }
    }
)


def _run_selectivo(
    tmp_path,
    archivos,
    compose_json,
    *,
    environment="qa",
    fail_runtime_preflight=False,
    dry_run=True,
    mover_exit=0,
    mover_salida="",
    frentes=(),
):
    """Deploy en dry-run con --diff-base: el plan sale de deploy_targets.py."""
    checkout = _backend_checkout(tmp_path)
    operacion = checkout / "src" / "scripts" / "operacion"
    (operacion / "deploy_targets.py").write_bytes(
        (REPO_ROOT / "src" / "scripts" / "operacion" / "deploy_targets.py").read_bytes()
    )
    (checkout / "src" / "backends" / "config").mkdir(parents=True)
    (checkout / "src" / "backends" / "config" / "backends.json").write_bytes(
        (REPO_ROOT / "src" / "backends" / "config" / "backends.json").read_bytes()
    )
    if frentes:
        compose_deploy = checkout / "docker" / "compose" / "docker-compose.deploy.yml"
        compose_deploy.write_text(
            "services:\n" + "".join(f"  {f}:\n" for f in frentes), encoding="utf-8"
        )
    (checkout / ".diff").write_text("\n".join(archivos) + "\n", encoding="utf-8")
    env_file = tmp_path / ".env"
    env_file.write_text(f"ENVIRONMENT={environment}\n", encoding="utf-8")
    fake_bin = tmp_path / "bin"
    fake_bin.mkdir()
    _fake_git(fake_bin)
    compose_config = tmp_path / "compose.json"
    compose_config.write_text(compose_json, encoding="utf-8")
    docker = fake_bin / "docker"
    docker.write_text(
        "#!/usr/bin/env bash\n"
        'if [[ "${FAIL_RUNTIME_PREFLIGHT:-0}" == 1 && "$*" == *"run --rm --no-deps runtime_permissions"* ]]; then exit 73; fi\n'
        'if [[ "$*" == *"mover_documentacion_cdi"* ]]; then\n'
        '  printf "%s" "${MOVER_SALIDA:-}"\n'
        '  exit "${MOVER_EXIT:-0}"\n'
        "fi\n"
        'if [[ "$*" == *"config --format json"* ]]; then\n'
        f'  cat "{compose_config}"\n'
        "fi\n"
        "exit 0\n",
        encoding="utf-8",
    )
    docker.chmod(0o755)
    env = os.environ.copy()
    env["ENV_FILE"] = str(env_file)
    env["SISOC_DEPLOY_PHASE_FILE"] = str(tmp_path / "phase")
    env["FAIL_RUNTIME_PREFLIGHT"] = "1" if fail_runtime_preflight else "0"
    env["MOVER_EXIT"] = str(mover_exit)
    env["MOVER_SALIDA"] = mover_salida
    env["PATH"] = f"{fake_bin}{os.pathsep}{env['PATH']}"
    return subprocess.run(
        [
            "bash",
            str(operacion / "deploy_refresh.sh"),
            *([] if fail_runtime_preflight or not dry_run else ["--dry-run"]),
            "--yes",
            "--allow-dirty",
            "--allow-branch-mismatch",
            "--without-mobile",
            "--diff-base",
            "b" * 40,
        ],
        cwd=checkout,
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )


def test_cambio_en_sisoc_core_recrea_solo_los_servicios_del_core(tmp_path):
    resultado = _run_selectivo(
        tmp_path, ["src/backends/sisoc_core/usuarios/views.py"], CORE_COMPOSE_JSON
    )

    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "servicios del core: django" in resultado.stdout
    assert "up -d --no-deps django" in resultado.stdout
    assert "run --rm migrator" in resultado.stdout
    assert "backend_pas" not in resultado.stdout
    assert "ocr_worker" not in resultado.stdout


def test_sin_servicios_del_core_resueltos_hace_deploy_completo(tmp_path):
    resultado = _run_selectivo(
        tmp_path, ["src/backends/sisoc_core/usuarios/views.py"], '{"services": {}}'
    )

    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "No se pudieron resolver los servicios del core" in resultado.stdout
    assert "--no-deps" not in resultado.stdout
    assert " up -d" in resultado.stdout


def test_cambio_usuarios_actualiza_importador_con_imagen_compuesta(tmp_path):
    config = json.loads(CORE_COMPOSE_JSON)
    config["services"]["user_import_worker"] = {
        "image": "sisoc/migrator:" + EXPECTED_REVISION,
        "environment": {"DJANGO_SERVICE_ROLE": "user_import_worker"},
    }
    config["services"]["mailing_worker"] = {
        "image": "sisoc/backend-comedores:" + EXPECTED_REVISION,
    }
    resultado = _run_selectivo(
        tmp_path, ["src/backends/sisoc_core/usuarios/views.py"], json.dumps(config)
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "up -d --no-deps django user_import_worker" in resultado.stdout
    assert "mailing_worker" not in resultado.stdout


def test_comedores_en_qa_no_recrea_workers_que_solo_existen_en_prd(tmp_path):
    # docker-compose.celery.yml entra en todos los entornos: su worker no es opcional.
    config = {
        "services": {
            "django": {},
            "backend_comedores": {},
            "celery_comedores_worker": {},
        }
    }
    resultado = _run_selectivo(
        tmp_path,
        ["src/backends/comedores/comedores/views.py"],
        json.dumps(config),
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert (
        "up -d --no-deps backend_comedores celery_comedores_worker\n"
        in resultado.stdout
    )
    assert "up -d --no-deps backend_comedores mailing_worker" not in resultado.stdout


def test_otro_backend_en_prd_actualiza_tambien_importador_del_migrador(tmp_path):
    config = {"services": {"backend_vat": {}, "user_import_worker": {}}}
    resultado = _run_selectivo(
        tmp_path, ["src/backends/vat/VAT/views.py"], json.dumps(config)
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "up -d --no-deps backend_vat user_import_worker" in resultado.stdout


def test_backend_ausente_en_compose_fuerza_fallback_completo(tmp_path):
    resultado = _run_selectivo(
        tmp_path,
        ["src/backends/comedores/comedores/views.py"],
        '{"services": {"django": {}}}',
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "No se pudieron resolver los servicios seleccionados" in resultado.stdout
    assert "up -d --no-deps" not in resultado.stdout


def test_selectivo_ocr_actualiza_su_worker_sin_reiniciar_portal(tmp_path):
    config = {"services": {"django": {}, "backend_ocr": {}, "ocr_worker": {}}}
    resultado = _run_selectivo(
        tmp_path, ["src/backends/ocr/ocr/services_ocr.py"], json.dumps(config)
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "up -d --no-deps backend_ocr ocr_worker" in resultado.stdout
    assert "up -d --no-deps django" not in resultado.stdout


def test_worker_ocr_ausente_fuerza_fallback_completo(tmp_path):
    resultado = _run_selectivo(
        tmp_path,
        ["src/backends/ocr/ocr/services_ocr.py"],
        '{"services": {"backend_ocr": {}}}',
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "No se pudieron resolver los servicios seleccionados" in resultado.stdout
    assert "up -d --no-deps" not in resultado.stdout


@pytest.mark.parametrize("environment", ["homologacion", "hml", "staging"])
def test_hml_runtime_permissions_precede_application_start(tmp_path, environment):
    checkout = _mobile_checkout(
        tmp_path, "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )
    result = _run_deploy(tmp_path, checkout, environment=environment)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "docker-compose.hml-runtime.yml" in result.stdout
    build = result.stdout.index("build runtime_permissions")
    down = result.stdout.index(" down ")
    preflight = result.stdout.index("run --rm --no-deps runtime_permissions")
    provision = result.stdout.rindex("run --rm --no-deps runtime_permissions")
    migration = result.stdout.index("run --rm migrator")
    startup = result.stdout.index(" up -d")
    assert build < preflight < down < migration < provision < startup
    assert result.stdout.count("run --rm --no-deps runtime_permissions") == 2


@pytest.mark.parametrize("environment", ["homologacion", "hml", "staging"])
def test_hml_preflight_failure_keeps_previous_services_running(tmp_path, environment):
    checkout = _mobile_checkout(
        tmp_path, "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )
    result = _run_deploy(
        tmp_path,
        checkout,
        environment=environment,
        dry_run=False,
        fail_runtime_preflight=True,
    )
    assert result.returncode == 73, result.stdout + result.stderr
    assert (tmp_path / "phase").read_text() == "precut"
    assert "run --rm --no-deps runtime_permissions" in result.stdout
    assert " down " not in result.stdout
    assert "run --rm migrator" not in result.stdout
    assert " up -d" not in result.stdout
    assert "Deploy refresh finalizado" not in result.stdout


@pytest.mark.parametrize("environment", ["qa", "prd"])
def test_other_environments_do_not_change_runtime_identity(tmp_path, environment):
    checkout = _mobile_checkout(
        tmp_path, "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )
    result = _run_deploy(tmp_path, checkout, environment=environment)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "docker-compose.hml-runtime.yml" not in result.stdout
    assert "runtime_permissions" not in result.stdout


@pytest.mark.parametrize("fail_preflight", [False, True])
def test_hml_selective_preflight_precedes_migration(tmp_path, fail_preflight):
    result = _run_selectivo(
        tmp_path,
        ["src/backends/sisoc_core/usuarios/views.py"],
        CORE_COMPOSE_JSON,
        environment="hml",
        fail_runtime_preflight=fail_preflight,
    )
    assert result.returncode == (73 if fail_preflight else 0), (
        result.stdout + result.stderr
    )
    preflight = result.stdout.index("run --rm --no-deps runtime_permissions")
    assert " down " not in result.stdout
    if fail_preflight:
        assert (tmp_path / "phase").read_text() == "precut"
        assert "run --rm migrator" not in result.stdout
        assert " up -d" not in result.stdout
    else:
        migration = result.stdout.index("run --rm migrator")
        provision = result.stdout.rindex("run --rm --no-deps runtime_permissions")
        startup = result.stdout.index("up -d --no-deps django")
        assert preflight < migration < provision < startup


def test_hml_no_services_skips_permission_provisioning(tmp_path):
    result = _run_selectivo(
        tmp_path, ["docs/indice.md"], CORE_COMPOSE_JSON, environment="hml"
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "runtime_permissions" not in result.stdout
    assert "run --rm migrator" not in result.stdout
    assert " up -d" not in result.stdout


@pytest.mark.parametrize("environment", ["hml", "qa", "prd"])
def test_todos_los_entornos_informan_el_corte_al_wrapper(tmp_path, environment):
    """#3091: sin la marca, un fallo de build en PRD disparaba el rollback completo."""
    checkout = _mobile_checkout(
        tmp_path, "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )
    result = _run_deploy(tmp_path, checkout, environment=environment, dry_run=False)
    assert result.returncode == 0, result.stdout + result.stderr
    assert (tmp_path / "phase").read_text() == "cut"


@pytest.mark.parametrize("environment", ["prd", "qa"])
def test_build_interrumpido_queda_antes_del_corte(tmp_path, environment):
    checkout = _mobile_checkout(
        tmp_path, "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )
    result = _run_deploy(
        tmp_path,
        checkout,
        environment=environment,
        dry_run=False,
        backend_only=True,
        extra_env={
            "FAKE_SERVICES": "django front_vpsl",
            "FAIL_BUILD_SERVICE": "front_vpsl",
        },
    )
    assert result.returncode == 137, result.stdout + result.stderr
    assert (tmp_path / "phase").read_text() == "precut"
    servicios = "front_vpsl" if environment == "prd" else "todos"
    assert f"Fallo el build ({servicios})" in result.stderr
    assert "antes del corte" in result.stderr
    assert " down " not in result.stdout
    assert "run --rm migrator" not in result.stdout
    assert " up -d" not in result.stdout
    assert "mover_documentacion_cdi" not in result.stdout


@pytest.mark.parametrize("environment", ["prd", "hml"])
def test_prd_y_hml_construyen_de_a_un_servicio_por_defecto(tmp_path, environment):
    checkout = _mobile_checkout(
        tmp_path, "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )
    result = _run_deploy(
        tmp_path,
        checkout,
        environment=environment,
        backend_only=True,
        extra_env={"FAKE_SERVICES": "django front_vpsl celery"},
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "build_parallelism=1" in result.stdout
    lines = result.stdout.splitlines()
    builds = [
        line.split(" build", 1)[1]
        for line in lines
        if line.endswith((" build django", " build front_vpsl", " build celery"))
    ]
    assert builds == [" django", " front_vpsl", " celery"]
    assert not any(line.endswith(" build") for line in lines)
    assert result.stdout.index(" build celery") < result.stdout.index(" down ")


def test_paralelismo_configurable_construye_por_lotes(tmp_path):
    checkout = _mobile_checkout(
        tmp_path, "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )
    result = _run_deploy(
        tmp_path,
        checkout,
        environment="prd",
        backend_only=True,
        extra_env={
            "FAKE_SERVICES": "django front_vpsl celery",
            "DEPLOY_BUILD_PARALLELISM": "2",
        },
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert result.stdout.count(" build django front_vpsl\n") == 1
    assert result.stdout.count(" build celery\n") == 1


def test_qa_conserva_el_build_sin_limite(tmp_path):
    checkout = _mobile_checkout(
        tmp_path, "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )
    result = _run_deploy(tmp_path, checkout, environment="qa", backend_only=True)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "build_parallelism=sin limite" in result.stdout
    assert any(line.endswith(" build") for line in result.stdout.splitlines())


def test_paralelismo_con_cero_a_la_izquierda_es_decimal(tmp_path):
    checkout = _mobile_checkout(
        tmp_path, "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )
    result = _run_deploy(
        tmp_path,
        checkout,
        environment="prd",
        backend_only=True,
        extra_env={"DEPLOY_BUILD_PARALLELISM": "08"},
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "build_parallelism=8" in result.stdout


def test_paralelismo_invalido_falla_antes_de_docker(tmp_path):
    checkout = _mobile_checkout(
        tmp_path, "git@github.com:secretarianaf/Espacios-Comunitarios.git"
    )
    result = _run_deploy(
        tmp_path,
        checkout,
        environment="prd",
        backend_only=True,
        extra_env={"DEPLOY_BUILD_PARALLELISM": "dos"},
    )
    assert result.returncode == 1
    assert "DEPLOY_BUILD_PARALLELISM" in result.stderr
    assert "+ docker" not in result.stdout


MOVER = "run --rm -T migrator python manage.py mover_documentacion_cdi --aplicar"


def test_deploy_completo_mueve_documentos_cdi_despues_de_migrar(tmp_path):
    resultado = _run_selectivo(
        tmp_path, ["docker/django/Dockerfile"], CORE_COMPOSE_JSON
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert (
        resultado.stdout.index("run --rm migrator")
        < resultado.stdout.index(MOVER)
        < resultado.stdout.index(" up -d")
    )


def test_selectivo_sin_migraciones_igual_mueve_documentos_cdi(tmp_path):
    config = {"services": {"django": {}, "front_vpsl": {}}}
    resultado = _run_selectivo(
        tmp_path,
        ["src/frontends/apps/vpsl/src/App.tsx"],
        json.dumps(config),
        frentes=("front_vpsl",),
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "run --rm migrator\n" not in resultado.stdout
    assert "build migrator" in resultado.stdout
    assert (
        resultado.stdout.index("build migrator")
        < resultado.stdout.index(MOVER)
        < resultado.stdout.index("up -d --no-deps")
    )


def test_hml_mueve_documentos_cdi_antes_de_reaplicar_permisos(tmp_path):
    resultado = _run_selectivo(
        tmp_path,
        ["src/backends/sisoc_core/usuarios/views.py"],
        CORE_COMPOSE_JSON,
        environment="hml",
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert resultado.stdout.index(MOVER) < resultado.stdout.rindex(
        "run --rm --no-deps runtime_permissions"
    )


def test_sin_servicios_a_desplegar_no_mueve_documentos_cdi(tmp_path):
    resultado = _run_selectivo(tmp_path, ["docs/indice.md"], CORE_COMPOSE_JSON)
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "mover_documentacion_cdi" not in resultado.stdout


def test_fallo_del_movimiento_cdi_falla_el_deploy_antes_de_levantar(tmp_path):
    resultado = _run_selectivo(
        tmp_path,
        ["docker/django/Dockerfile"],
        CORE_COMPOSE_JSON,
        dry_run=False,
        mover_exit=74,
    )
    assert resultado.returncode != 0
    assert "mover_documentacion_cdi fallo" in resultado.stderr
    assert " up -d" not in resultado.stdout


def test_conflictos_cdi_no_fallan_el_deploy_y_se_listan(tmp_path):
    salida = (
        "MOVIDO pk=1: documentacion/a.pdf -> cdi/documentacion/1_a.pdf\n"
        "CONFLICTO pk=2: cdi/documentacion/2_b.pdf existe con otro contenido\n"
        "PENDIENTE pk=3: no se pudo comprobar Comedores\n"
        "EN USO pk=4: documentacion/c.pdf lo usa otra fila; no se borra\n"
        "Resumen: movidos=1 conflictos=1\n"
    )
    resultado = _run_selectivo(
        tmp_path,
        ["docker/django/Dockerfile"],
        CORE_COMPOSE_JSON,
        dry_run=False,
        mover_salida=salida,
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "[REVISAR-CDI] CONFLICTO pk=2" in resultado.stdout
    assert "[REVISAR-CDI] PENDIENTE pk=3" in resultado.stdout
    assert "[REVISAR-CDI] EN USO pk=4" in resultado.stdout
    assert "[REVISAR-CDI] MOVIDO" not in resultado.stdout


def test_movimiento_cdi_limpio_no_pide_revision(tmp_path):
    resultado = _run_selectivo(
        tmp_path,
        ["docker/django/Dockerfile"],
        CORE_COMPOSE_JSON,
        dry_run=False,
        mover_salida="Resumen: movidos=0\n",
    )
    assert resultado.returncode == 0, resultado.stdout + resultado.stderr
    assert "REVISAR-CDI" not in resultado.stdout
