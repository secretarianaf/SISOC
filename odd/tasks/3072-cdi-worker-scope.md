# PR #3072 — alcance de gestión de trabajadores CDI
Rama del PR contra homologacion; un solo PR existente. Runner: pytest/SQLite, Docker sin red.

## Specs
- S1: «analizalo, planifica su arreglo y orquesta su desarrollo para dejarlo mergeable». Corregir el bloqueo identificado: «los trabajadores de su CDI», sin convertir lectura nacional en gestión nacional, conservando la consulta y el Excel del Analista.
- S2: Corregir el rollback identificado como incompleto: revertir código no revoca permisos sembrados ni deshace bajas lógicas.
- S3: Verificar candidato y CI del PR sin fusionar, desplegar ni operar sobre bases de datos remotas.

## Tasks
- [x] T1 · S1 · inline · `9fa7ca6d3`; riesgo 2, revisión independiente y probe de roles locales verificado.
- [x] T2 · S2 · inline · `9fa7ca6d3`; reversión y permisos persistidos documentados.
- [ ] T3 · S3 · inline · checks, push ordinario y estado GitHub.

## Log
- L1: analizalo, planifica su arreglo y orquesta su desarrollo para dejarlo mergeable
- Base del arreglo: a4eb3707b. Worktree aislado; no se modifica conger. RDD deshabilitado.
- RED: la tarjeta de otro CDI ofrecía alta; GREEN: alcance y enlaces correctos. Suite focal 118 aprobadas. Suite CDI + usuarios 1381 aprobadas y 4 omitidas antes de reforzar un probe de roles locales; probe final 1 aprobado.
- Verificador independiente: confirmó roles y alcance; su fixture de revocación necesitaba cambiar estado, no el flag derivado. Probe adaptado y verificado en la regresión final.
- Orca/SQLite sintético: CDI propio muestra las tres acciones; CDI ajeno y ficha dejan solo lectura, acceso por teclado a ficha y tarjeta visible a 390 px. Pestaña y contenedor cerrados.
- Black, djLint, pylint de módulos modificados, check_docs_paths y diff --check aprobados. CI del nuevo candidato se confirma en GitHub.
