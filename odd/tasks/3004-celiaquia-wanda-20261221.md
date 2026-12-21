# Celiaquía v2: observaciones de Wanda del 21/12 (#3004)
Objective: fix the four findings of https://github.com/secretarianaf/SISOC/issues/3004#issuecomment-7920653835 in `/v2/celiaquia`. Branch `fix/3004-celiaquia-wanda-20261221` from `origin/development` (`bdd344355`). Delivery: work-unit commits, PR to `development`. Runners: pytest in Docker (`~/.local/bin/heavy-run docker --project-dir <worktree> sisoc-conger-backend:3004 bash -lc 'cd /workspace && export PYTHONPATH=/workspace/src/backends && python -m pytest -q -p no:cacheprovider <paths>'`), Vitest (`src/frontends/apps/celiaquia`, `npx vitest run`).

## Specs

- S1. "Se solicita incorporar un elemento visual en el Front (por ejemplo, una flecha o indicador) que permita identificar claramente qué responsable está asociado a cada beneficiario." / "Actualmente DE LOS SANTOS BLANCA SUSANA figura como responsable y beneficiaria pero no muestra el vinculo." Target look (Wanda's capture): the responsable row shows "1 hijo a cargo" under its role, and each beneficiary under its responsable appears right below it with an arrow (↳). Applies to the legajos table of `/v2/celiaquia/expedientes/<id>` (`componentes/LegajosTable.tsx`), including doble rol (`beneficiario_y_responsable`). Source of truth: `GrupoFamiliar` via `FamiliaService` (as the classic view does).
- S2. "Las subsanaciones deben mostrarse en formato de lista, permitiendo visualizar cada observación de manera individual." / "Actualmente se presentan como un único bloque de texto". Source: `SubsanacionObservacion` rows of the subsanación (tipo + detalle), shown one per item in the legajo detail ("Subsanación pedida") and in the subsanación history.
- S3. "Al ingresar con el rol Coordinador, no se encuentra habilitada la funcionalidad para realizar comentarios técnicos." / "Se solicita habilitar esta opción para dicho rol." / "debe incorporarse el desplegable con las respuestas precargadas, al igual que en los demás perfiles". Observed error: "Permiso denegado." with no pre-filled dropdown. Code evidence: a plain coordinator already passes (`test_comentarios_tecnicos_api_v2.py`); the only path where the session says Coordinación but `exigir_rol_nacion_a_comentarios` denies is a superuser whose profile has `es_usuario_provincial=True` (`scope.rol_celiaquia` puts admin first; the comment guard puts the territorial flag first). Fix: make the comment guard follow the same precedence as the session role (superuser counts as Nación). ASSUMPTION: Wanda's QA account matches that case; not verified against QA data.
- S4. "Al momento de realizar una subsanación desde el perfil Provincia, el desplegable no permite seleccionar qué observación se desea subsanar." / "Actualmente, únicamente aparece la opción \"Todas las observaciones\"." / "Se solicita que el desplegable permita seleccionar individualmente las observaciones o los organismos correspondientes (por ejemplo, RENAPER y ANSES)". Fix: "Responde a" lists the active subsanación's `SubsanacionObservacion` rows (the ids `SubsanacionService.responder` already validates) instead of the Nación-only `motivo-preview`.

## Tasks

- T1 [S1] family link in the legajos table (API field + table nesting) — delegated (parallel unit, worktree `3004-wanda-1221-t1`) — pending
- T2 [S2,S4] structured subsanación observations in the API, list display and "Responde a" options — delegated (parallel unit, worktree `3004-wanda-1221-t2`) — pending
- T3 [S3] comment guard precedence for superusers — inline (high-risk item 2: permissions) + independent verifier — pending
- T4 integrate, regenerate OpenAPI, full checks, browser evidence, docs/registro, PR — inline — pending

Route evidence: T1 and T2 are independent behaviors with disjoint front files, each several files and 100+ lines (Writer trigger a). They share `api_serializers.py` (different serializers) and the generated OpenAPI files, so they run in isolated worktrees and the parent regenerates OpenAPI after merging.

## Log

- L1 (2026-12-21, user): "planifica y arregla todos los puntos /issue-solver  https://github.com/secretarianaf/SISOC/issues/3004#issuecomment-7920653835"
- L2: Read-only verification earlier the same day: all four points still open on `bdd344355` (QA `10.80.9.15` deploys `development`; no Celiaquía change after the test).
- L3: Mapping: v2 `LegajoSerializer` has no family fields and the list is ordered by `-creado_en`; `estructura-familiar` endpoint returns model instances (untested, unused by the front). `Subsanacion.motivo_general` is the joined string; `SubsanacionObservacion(tipo, detalle)` rows exist; `SubsanacionArchivo.observacion` FK and `SubsanacionService.responder` accept only those ids; `motivo-preview` returns `HistorialComentarios` ids and is Nación-only (403 for Provincia).
