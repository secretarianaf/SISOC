# Sincronización de producción hacia homologación

Se integra `main` (`4400c4389`) sobre `homologacion` (`0d5534289`) sin incluir
el contenido del PR #3109. El merge conserva ambos historiales; para completarlo
en GitHub se necesita un merge commit, no squash ni rebase.

## Dispositivos

La baja operativa y la reactivación de homologación conservan `estado` y
`fecha_baja`. La Papelera de producción conserva su mecanismo de eliminación
lógica, restauración y auditoría. Restaurar un dispositivo no cambia su estado
operativo previo.

La migración `0010_merge_dispositivo_baja_y_papelera` une las dos ramas del
grafo sin ejecutar operaciones propias. No renombra ni sustituye las
migraciones previas.

## Verificación

- `makemigrations --check --dry-run`: sin cambios. Antes de unir el grafo
  Django detectaba dos puntas de migración para Dispositivos.
- En SQLite aislado se aplicó la migración de unión partiendo de cada una de las
  dos migraciones `0009`. En cada caso se aplicó únicamente la rama faltante
  y la unión, y quedaron presentes los cuatro campos.
- La regresión de eliminación y restauración valida auditoría y conservación
  del estado y la fecha de baja, tanto para dispositivos activos como dados
  de baja. La suite de Dispositivos y DataCalle pasó: 495 pruebas.
- No se consultaron bases reales ni se ejecutó un despliegue.
