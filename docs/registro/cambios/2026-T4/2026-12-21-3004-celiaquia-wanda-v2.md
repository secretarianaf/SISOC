# Cambio: vínculo familiar, observaciones de subsanación y comentarios técnicos en Celiaquía v2 (#3004)

## Problema

En QA (`/v2/celiaquia/expedientes/478`), Wanda reportó cuatro puntos ([comentario en #3004](https://github.com/secretarianaf/SISOC/issues/3004#issuecomment-7920653835)):

1. La tabla de legajos no muestra el vínculo entre responsable y beneficiario.
2. La subsanación se ve como un solo bloque de texto, no como una lista de observaciones.
3. Coordinación recibe "Permiso denegado." al agregar un comentario técnico, y no ve las respuestas precargadas.
4. En la respuesta de la provincia, "Responde a" solo ofrece "Todas las observaciones".

## Qué cambió

### 1. Vínculo responsable → hijo (tabla de legajos)

- La API del legajo (`LegajoSerializer`) suma dos campos de solo lectura:
  - `responsable_legajo_id`: el legajo del responsable, si está en el mismo expediente.
  - `hijos_a_cargo`: cuántos hijos tiene a cargo en ese expediente.
- `FamiliaService.vinculos_familiares_de_legajos()` arma el mapa a partir de `GrupoFamiliar`, en dos consultas para todos los expedientes del listado.
- La tabla agrupa a cada hijo debajo de su responsable con "↳". En la columna Rol se lee "N hijo(s) a cargo". Se hizo como el agrupamiento familiar de la vista clásica (`views/expediente.py`).

### 2. y 4. Observaciones de la subsanación

- La API expone las observaciones una por una (`SubsanacionObservacion`: `id`, `tipo`, `tipo_display`, `detalle`):
  - en el legajo, como `subsanacion_tecnica_observaciones`;
  - en el historial, como `observaciones` de cada subsanación.
- El detalle y el historial las muestran como lista. Si una subsanación vieja no tiene observaciones guardadas, se muestra el texto de `motivo_general` como antes.
- "Responde a" ofrece "Todas las observaciones" y cada observación por separado ("RENAPER: …", "ANSES: …"). El valor enviado es el `id` de la observación, que es lo que `SubsanacionService.responder` ya aceptaba. Se hizo como `subsanacion_obs_data` de la vista clásica.
- El menú de "Responde a" toma el ancho del campo y el texto largo baja de línea, como el de `ComentariosTecnicos`.

### 3. Comentarios técnicos (permisos)

- **Causa:** el rol de la sesión (`scope.rol_celiaquia`) le da prioridad al superusuario, que se ve como Coordinación aunque su perfil sea provincial. El guard de comentarios (`exigir_rol_nacion_a_comentarios`) revisaba primero el perfil territorial. Así, la pantalla ofrecía comentar y la API respondía 403, también en el catálogo de respuestas precargadas.
- **Cambio:** el guard sigue la misma prioridad que la sesión. El superusuario puede comentar aunque tenga perfil provincial. Para el resto de los usuarios no cambia nada: un coordinador con perfil territorial sigue siendo Provincia y sigue sin poder comentar.

## Verificación

- Tests nuevos:
  - `test_comentarios_tecnicos_superusuario.py`: superusuario con perfil provincial (catálogo 200 y alta 201), coordinador (200/201) y coordinador con perfil territorial (403, sin comentario creado). RED observado antes del cambio.
  - `test_api_subsanacion_observaciones.py` (6) y `test_api_legajos_familia.py` (6, incluye que no se crucen vínculos entre expedientes). RED de back observado.
  - `subsanacionObservaciones.test.tsx` (6) y `LegajosTable.test.tsx` (4). Los tests de front se escribieron junto con el código; no se observó su RED.
- Suite de Celiaquía: 1100 tests pasaron. Detectó que el mapa familiar por expediente sumaba consultas en los titulares del cupo; se corrigió armándolo en una pasada.
- Vitest de `apps/celiaquia`: 310 tests pasaron. `npm run typecheck` y ESLint sin errores. pylint 10/10.
- Un verificador independiente revisó el cambio de permisos: PASS, y solo cambia el caso del superusuario con perfil provincial.
- Recorrido en el navegador de Orca con Vite y datos sintéticos, en escritorio y en iPhone 12. Capturas en [`capturas/3004-wanda-1221/`](capturas/3004-wanda-1221/).

## Límites

- **Supuesto sin confirmar (punto 3):** el arreglo explica el síntoma si la cuenta de Wanda en QA es superusuario con perfil provincial. No se pudo verificar sin acceso a los datos de QA. Si su cuenta es otra, el 403 tiene otra causa y hay que revisarlo con ese usuario.
- La tabla pagina en el navegador: una familia puede quedar repartida entre dos páginas.
- Los grupos siguen el orden del listado (`-creado_en`) del primer integrante.
- En móvil la columna Rol no se muestra; el vínculo se ve por la flecha "↳".
- La vista clásica de comentarios (`LegajoComentarioListView`, `_es_autor_provincial`) todavía trata a ese superusuario como Provincia. Quedó fuera de este cambio.
- No se probó contra Django con datos reales; falta el recorrido en QA.
