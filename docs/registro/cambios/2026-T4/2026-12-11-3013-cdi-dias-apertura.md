# Cambio: días de apertura en el legajo del CDI (#3013)

## Alcance

El legajo del CDI suma el botón «Días de apertura», donde se responde Sí o No a «El CDI abrió el 90% o más de los días de apertura previstos». La respuesta es mensual. Se hizo como el botón «Estado» (#2945), en la versión clásica y en React.

Código principal, en `src/backends/cdi/centrodeinfancia/`:

- `models.py`: modelo `DiasAperturaCDI`, con una fila por centro y mes.
- `services_dias_apertura.py`: reglas de carga, corrección, pendientes e historial.
- `access.py`: quién ve, quién carga y quién corrige.
- `views_dias_apertura.py`: los dos POST del modal.
- `filter_config.py` y `services_reportes.py`: filtros del listado y Excel.

La pantalla React está en `src/frontends/apps/sisoc/src/routes/cdiCentroDetalle.tsx`.

## Comportamiento

### Carga

- Se habilitan el mes anterior y el mes en curso, solo si el CDI funciona en ese mes según sus meses de funcionamiento.
- Cada mes se carga una sola vez. Después no se edita.
- Responder «No» no pide ningún dato más.
- Sin ninguna respuesta, el legajo muestra «Sin dato». Mientras falte cargar un mes habilitado, muestra «Pendiente».
- Si el CDI no tiene meses de funcionamiento cargados, el modal explica cómo completarlos y no habilita nuevas declaraciones. El listado y el Excel muestran «Sin dato» para meses sin respuesta; el historial existente se conserva.

### Corrección

Un mes ya cargado no se puede editar mediante la carga ordinaria. SIMEPI Administrador tiene una acción separada y auditada para corregirlo con un motivo obligatorio. El historial del legajo y el Excel muestran la corrección.

### Permisos

| Acción | Quién |
|-|-|
| Ver | Quienes acceden al legajo, salvo los trabajadores del CDI que no son Director/a o coordinador/a ni Administrativo/a |
| Cargar | SIMEPI EGP, CDI - Referente centro y los trabajadores Director/a o coordinador/a o Administrativo/a |
| Corregir | SIMEPI Administrador |

El superusuario puede todo. El alcance territorial y el corte por función son los de la Fuerza de Trabajo (#2943).

Se agregan dos permisos, `cambiar_dias_apertura_centrodeinfancia` y `corregir_dias_apertura_centrodeinfancia`. Están separados porque quien carga no puede corregir. `create_groups` los asigna a los grupos.

### Listado y Excel

- El listado suma los filtros «Días de apertura (mes anterior)» y «Días de apertura (mes en curso)». Son dos campos fijos porque el motor de filtros no combina mes y valor en una misma condición.
- La hoja de CDI del Excel suma al final la columna `dias_apertura_mes_anterior`.
- La hoja nueva «Dias de apertura» trae una fila por CDI y mes, con los datos de la corrección, solo para los centros cuyo dato de apertura puede ver el usuario.
- En la hoja «CDI», la columna de días de apertura queda vacía cuando el usuario no puede ver ese dato. Los centros y demás columnas del reporte conservan su alcance.
- El motivo de corrección se exporta como texto literal, sin que Excel lo interprete como fórmula o error.

### Compatibilidad

Los CDI existentes empiezan sin respuestas. Las migraciones `0058_dias_apertura` y `0059_dias_apertura_correccion` crean la tabla y los permisos, y no modifican datos previos.

## Verificación

En local, después de traer `development`:

- `pytest` sobre `src/backends/cdi`, `src/backends/kernel/users` y `src/backends/kernel/core`: 1559 pruebas aprobadas, 4 omitidas y 2 fallas. Las 2 son `test_admin_operaciones_cdi.py::test_listados_sin_n_mas_1` (`AccesoCDI` y `NominaCentroInfancia`), sobre listados del admin que este cambio no modifica.
- `vitest` sobre `cdiCentroDetalle`: 16 pruebas aprobadas. `tsc`, `eslint` y el build de `apps/sisoc`, sin errores.
- `makemigrations --check`: sin cambios pendientes. `black` y `djlint`: sin cambios.
- La suite completa de backend no se corrió en local; la corre CI.

- Revisión del XLSX: 57 pruebas de corrección y reportes pasaron en Docker local. Las regresiones verifican el tipo y el valor del motivo, y que una descarga con roles mixtos limite solo los datos de apertura. No verifica despliegue ni aceptación funcional.

- Regla de calendario: las pruebas de servicio y API fallaron antes del cambio porque ofrecían dos meses sin calendario. Después, pasaron las 104 pruebas focalizadas de servicio, permisos, legajo y reportes en Docker con SQLite. En Orca se verificó el legajo clásico con datos sintéticos: el modal abre por teclado, muestra el aviso y no ofrece mes ni confirmación, en escritorio y a 390 px. No se repitió el recorrido React en navegador para este ajuste; el contrato JSON conserva la forma y la regresión existente de React cubre la lista vacía.
