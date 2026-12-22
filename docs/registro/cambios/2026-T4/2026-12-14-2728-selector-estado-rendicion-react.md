# Selector «Modificar estado de la rendición» en la pantalla React (#2728)

## Qué cambia

El selector del usuario revisor de estados (punto 1 del issue) ahora también
aparece en la pantalla React del detalle de la rendición, dentro de «Acciones
del proceso». Hasta ahora solo estaba en la pantalla Django: en los ambientes
que sirven el front React, como homologación, el selector no se veía aunque el
usuario tuviera el permiso `change_review_stage_state`.

Continúa `docs/registro/cambios/2026-T4/2026-11-11-2728-revisor-estados-rendiciones.md`.

## Decisiones

- La API del detalle (`web_api_rendicion_detalle.py`) envía `estados_revision`,
  la misma lista que el contexto nativo `estados_revision_disponibles`: vacía
  sin el permiso o fuera de Revisión Territorial y Revisión para Carga. La regla
  sigue en `RendicionProcesoService.estados_revision_disponibles`; no se
  duplicó en React.
- El formulario React envía el mismo POST nativo (`estado_revision`) que la
  pantalla Django, como el resto de las acciones del proceso. El cambio de
  estado, sus validaciones y su permiso siguen en la vista nativa.
- Se hizo como la previsualización del PDF (#2999), que se aplicó en las dos
  pantallas a través de la API del detalle.

## Despliegue

Sin migraciones, permisos ni settings nuevos.
