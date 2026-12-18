"""Transición y rollback de rutas, sin Git, Docker ni servidores reales."""

import os
import shutil
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[4]
WRAPPER = REPO_ROOT / "src/scripts/operacion/deploy_verified.sh"
BASH = (
    str(Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Git/bin/bash.exe")
    if os.name == "nt"
    else shutil.which("bash")
)
pytestmark = pytest.mark.skipif(
    not BASH or not Path(BASH).is_file(), reason="Requiere Bash"
)
PREVIOUS = "a" * 40
EXPECTED = "b" * 40


def _script(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(("#!/usr/bin/env bash\nset -eu\n" + content).encode("utf-8"))
    path.chmod(0o755)


@pytest.mark.parametrize("refresh_falla", [None, "preflight", "build_sin_fase"])
@pytest.mark.parametrize("rollback_legacy", [False, True])
@pytest.mark.parametrize("fail_health", [False, True])
@pytest.mark.parametrize("cleanup_falla", [False, True])
def test_wrapper_transicion_y_rollback(
    tmp_path, rollback_legacy, fail_health, cleanup_falla, refresh_falla
):
    fail_preflight = refresh_falla is not None
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    registry = checkout / "src/backends/config/backends.json"
    registry.parent.mkdir(parents=True)
    registry.write_text("{}", encoding="utf-8")
    compose = checkout / "docker/compose/docker-compose.deploy.yml"
    compose.parent.mkdir(parents=True)
    compose.write_text("", encoding="utf-8")
    (checkout / ".head").write_text(PREVIOUS, encoding="utf-8")
    new_scripts = checkout / "src/scripts"
    old_scripts = checkout / "scripts" if rollback_legacy else new_scripts
    refresh = 'printf "refresh:%s\\n" "$*" >> "$MOCK_LOG"\n'
    # El deploy_refresh.sh nuevo admite --diff-base; el de main lo rechaza.
    pending = "# --diff-base\n" + refresh
    if refresh_falla == "preflight":
        pending += 'printf precut > "$SISOC_DEPLOY_PHASE_FILE"\nexit 73\n'
    elif refresh_falla == "build_sin_fase":
        # #3091: el build muere (SIGKILL) antes de que el refresh escriba nada.
        pending += "exit 137\n"
    else:
        pending += 'if [[ -n "${SISOC_DEPLOY_PHASE_FILE:-}" ]]; then printf cut > "$SISOC_DEPLOY_PHASE_FILE"; fi\n'
    _script(checkout / "pending_refresh.sh", pending)
    _script(
        old_scripts / "operacion/deploy_refresh.sh",
        (
            '[[ " $* " != *" $MOCK_FLAG_NUEVO "* ]] || exit 3\n'
            if rollback_legacy
            else "# --diff-base\n"
        )
        + refresh,
    )
    _script(old_scripts / "infra/healthcheck_hml.sh", "exit 0\n")
    new_scripts.joinpath("operacion").mkdir(parents=True, exist_ok=True)
    _script(new_scripts / "infra/healthcheck_hml.sh", "exit 0\n")
    if not rollback_legacy:
        (new_scripts / "operacion/deploy_refresh.sh").unlink()

    fake_bin = tmp_path / "bin"
    _script(
        fake_bin / "git",
        """[[ "$1" == "-C" ]]
repo="$2"
shift 2
case "$1" in
  branch) echo homologacion ;;
  diff|fetch) exit 0 ;;
  show) printf "exit 0\n" ;;
  rev-parse)
    if [[ "$2" == HEAD ]]; then cat "$repo/.head"; else echo "$MOCK_EXPECTED"; fi ;;
  merge)
    printf 'merge:%s\\n' "$3" >> "$MOCK_LOG"
    cp "$repo/pending_refresh.sh" "$repo/src/scripts/operacion/deploy_refresh.sh"
    echo "$MOCK_EXPECTED" > "$repo/.head" ;;
  reset)
    printf 'reset:%s\\n' "$3" >> "$MOCK_LOG"
    if [[ "$MOCK_LEGACY" == 1 ]]; then
      mv "$repo/src/scripts/operacion/deploy_refresh.sh" "$repo/removed_refresh.sh"
      mv "$repo/src/scripts/infra/healthcheck_hml.sh" "$repo/removed_health.sh"
      rm -r "$repo/docker" "$repo/src/backends"
    fi
    echo "$MOCK_PREVIOUS" > "$repo/.head" ;;
  *) exit 2 ;;
esac
""",
    )
    _script(
        fake_bin / "docker",
        """printf 'docker:%s\\n' "$*" >> "$MOCK_LOG"
if [[ "$MOCK_FAIL" == 1 && "$SISOC_RELEASE_SHA" == "$MOCK_EXPECTED" && "$*" == *"migrate --check"* ]]; then
  exit 1
fi
case "$1 $2" in
  "ps -aq") [[ "$MOCK_CLEANUP_FALLA" == 0 ]] || exit 1; echo contenedor ;;
  "inspect --format") echo sha256:en-uso ;;
  "image ls")
    echo "sisoc/core:$MOCK_EXPECTED sha256:actual"
    echo "sisoc/core:$MOCK_PREVIOUS sha256:anterior"
    echo "sisoc/core:viejo sha256:viejo"
    echo "sisoc/backend-cdi:viejo sha256:en-uso" ;;
esac
exit 0
""",
    )
    _script(fake_bin / "python3", '[[ -f "$3" ]]\necho backend_demo\n')
    _script(fake_bin / "sleep", "exit 0\n")
    log = tmp_path / "calls.log"
    env = os.environ.copy()
    env.update(
        SISOC_ROOT_DIR=checkout.as_posix(),
        MOCK_LOG=log.as_posix(),
        MOCK_EXPECTED=EXPECTED,
        MOCK_PREVIOUS=PREVIOUS,
        MOCK_FAIL=str(int(fail_health)),
        MOCK_CLEANUP_FALLA=str(int(cleanup_falla)),
        MOCK_LEGACY=str(int(rollback_legacy)),
        MOCK_FLAG_NUEVO="--diff-base",
        MOCK_BIN=fake_bin.as_posix(),
        PATH=str(fake_bin) + os.pathsep + env["PATH"],
    )
    env.pop("GITHUB_STEP_SUMMARY", None)
    result = subprocess.run(
        [
            BASH,
            "-c",
            'if command -v cygpath >/dev/null; then MOCK_BIN=$(cygpath -u "$MOCK_BIN"); fi; '
            'export PATH="$MOCK_BIN:$PATH"; '
            '[[ "$(command -v git)" == "$MOCK_BIN/git" ]] || exit 99; '
            'exec bash "$@"',
            "_",
            WRAPPER.as_posix(),
            "--environment",
            "homologacion",
            "--expected-revision",
            EXPECTED,
        ],
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=15,
    )

    assert log.is_file(), result.stdout + result.stderr
    calls = log.read_text(encoding="utf-8")
    assert calls.startswith(f"merge:{EXPECTED}\nrefresh:"), result.stderr
    assert "--skip-pull" in calls
    if fail_preflight:
        assert result.returncode == (73 if refresh_falla == "preflight" else 137)
        assert "Fallo antes del corte" in result.stdout, result.stdout
        assert f"version activa sigue siendo {PREVIOUS}" in result.stdout
        assert f"reset:{PREVIOUS}" in calls
        assert calls.count("refresh:") == 1
        assert "docker:" not in calls
        assert "Rollback verificado" not in result.stdout
        assert (checkout / ".head").read_text(encoding="utf-8").strip() == PREVIOUS
        return
    if fail_health:
        assert result.returncode != 0
        assert f"reset:{PREVIOUS}" in calls
        assert f"--expected-revision {PREVIOUS}" in calls
        assert "Rollback verificado" in result.stdout, result.stderr
        rollback = calls.split(f"reset:{PREVIOUS}\n", 1)[1]
        if rollback_legacy:
            # main: refresh completo, compose de la raíz y migrate en django.
            assert "--diff-base" not in rollback
            assert f"-f {checkout.as_posix()}/docker-compose.deploy.yml" in rollback
            assert "exec -T django python manage.py migrate --check" in rollback
            assert "migrator" not in rollback
        else:
            assert f"--diff-base {EXPECTED}" in rollback
            assert "docker/compose/docker-compose.deploy.yml" in rollback
        # Si el deploy falla no se limpia: el rollback puede usar las imágenes.
        assert "docker:image rm" not in calls
    else:
        assert result.returncode == 0, result.stderr
        assert "reset:" not in calls
        # Solo se borra la imagen que no usa ningún contenedor ni es de la
        # revisión desplegada o la anterior.
        borradas = [
            linea for linea in calls.splitlines() if linea.startswith("docker:image rm")
        ]
        if cleanup_falla:
            # El deploy ya estaba verificado: la limpieza fallida solo avisa.
            assert borradas == []
            assert "limpieza de imagenes viejas no termino" in result.stdout
        else:
            assert borradas == ["docker:image rm sisoc/core:viejo"]
            assert "docker:builder prune -f --filter until=72h" in calls
    assert (checkout / ".head").read_text(encoding="utf-8").strip() == (
        PREVIOUS if fail_health else EXPECTED
    )


def test_checkout_sucio_informa_el_primer_error_sin_tocar_nada(tmp_path):
    """#3091: el reintento tras un rollback interrumpido debe decir por qué se frena."""
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    fake_bin = tmp_path / "bin"
    log = tmp_path / "calls.log"
    _script(
        fake_bin / "git",
        """[[ "$1" == "-C" ]]
shift 2
printf 'git:%s\\n' "$*" >> "$MOCK_LOG"
case "$1" in
  branch) echo main ;;
  diff) exit 1 ;;
  status) printf ' M src/a.py\\n D src/b.py\\n' ;;
  *) exit 2 ;;
esac
""",
    )
    _script(fake_bin / "docker", 'printf "docker:%s\\n" "$*" >> "$MOCK_LOG"\n')
    env = os.environ.copy()
    env.update(
        SISOC_ROOT_DIR=checkout.as_posix(),
        MOCK_LOG=log.as_posix(),
        PATH=str(fake_bin) + os.pathsep + env["PATH"],
    )
    result = subprocess.run(
        [
            BASH,
            WRAPPER.as_posix(),
            "--environment",
            "production",
            "--expected-revision",
            EXPECTED,
        ],
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=15,
    )
    calls = log.read_text(encoding="utf-8")
    assert result.returncode == 1
    assert "2 archivos tracked modificados" in result.stderr, result.stderr
    assert "src/b.py" in result.stderr
    assert "deploy_automatizado.md" in result.stderr
    assert "docker:" not in calls
    assert not any(
        line.startswith(
            ("git:fetch", "git:merge", "git:reset", "git:checkout", "git:stash")
        )
        for line in calls.splitlines()
    )
