# Cambio: ajustes de QA en la v2 de Celiaquía (#3004)

## Alcance

Seis observaciones de QA sobre `/v2/celiaquia` ([comentario del 16/12](https://github.com/secretarianaf/SISOC/issues/3004#issuecomment-7776039636)):

1. Vista previa automática del Excel al crear el expediente: `src/frontends/apps/celiaquia/src/pages/ExpedienteFormPage.tsx`.
2. La documentación adjunta aparece sin recargar: `src/frontends/apps/celiaquia/src/componentes/ArchivosLegajo.tsx`.
3. Al corregir una fila del Excel se marcan los campos con error: `src/frontends/apps/celiaquia/src/componentes/RegistrosErroneos.tsx` y `src/backends/celiaquia/celiaquia/api_serializers.py`.
4. Edad del responsable: `src/backends/celiaquia/celiaquia/services/importacion_service/impl.py`.
5. Respuestas precargadas en comentarios técnicos: `src/frontends/apps/celiaquia/src/componentes/legajo/ComentariosTecnicos.tsx` y `src/backends/celiaquia/celiaquia/api_views.py`.
6. Nacionalidad «ARGENTINA» y estado de la fila corregida: `src/backends/celiaquia/celiaquia/services/registros_erroneos_service/impl.py` y `RegistrosErroneos.tsx`.

## Comportamiento

- **Crear expediente.** Al adjuntar un Excel válido se genera la vista previa sola y, si sale bien, se habilita «Crear expediente». «Previsualizar Excel» queda como reintento.
- **Documentación.** Al subir un archivo se invalida todo el expediente en caché, así que el detalle del legajo muestra el archivo sin recargar.
- **Edad del responsable.** La única regla es que tenga 18 años o más; puede ser menor que el beneficiario. El control de 18 años corre aunque falte la fecha del beneficiario. Se eliminó `validar_relacion_responsable_beneficiario`, que solo usaban sus tests.
- **Corregir una fila.**
  - El listado v2 de registros erróneos devuelve `invalid_fields` y el modal marca esos campos desde que se abre. Los errores de edad del responsable apuntan a `fecha_nacimiento_responsable`.
  - Un 400 trae texto legible en `detail`, sin la representación de lista de Python.
  - Las marcas siguen a la última validación: tras un 400, o si la fila se guarda pero no se procesa, se marcan solo los campos del error nuevo.
  - El mensaje de edad dice «Responsable debe ser mayor de 18 años (tiene N)»; antes decía «anos».
  - Los desplegables preseleccionan la opción cuyo nombre coincide con el texto del Excel (sin distinguir mayúsculas ni tildes). Así «ARGENTINA» queda elegida y se envía su id.
- **Guardar y validar.** Una fila corregida ahora se procesa como en «Reprocesar todos», pero solo esa fila: crea el legajo o lo excluye por conflicto, y sale de la lista. La respuesta suma el resumen del reproceso (`creados`, `excluidos`, `errores`, etc.) y el aviso informa el resultado real. Esto cumple lo que el modal ya prometía («si está bien, se crea el legajo»). La pantalla Django clásica no cambia. Esta decisión la propuso el agente a partir del texto del modal y del pedido de QA.
- **Comentarios técnicos.** Nuevo `GET /api/celiaquia/legajos/comentarios-tecnicos/catalogo/` para roles de Nación. El diálogo v2 ofrece las respuestas del tipo elegido, y «Otros» exige texto. La lista de respuestas tiene el ancho del campo y las respuestas largas bajan de línea; antes se estiraba hasta casi todo el ancho de la pantalla. Si el catálogo no carga, queda el comportamiento anterior (solo texto libre). Ver `docs/implementaciones/celiaquia_comentarios_tecnicos.md`.

Los cambios de API son aditivos: un campo nuevo en el listado, campos nuevos en la respuesta de `actualizar` y un endpoint nuevo. Se regeneraron `src/frontends/packages/api/openapi.celiaquia.yaml` y `src/backends/config/url_registry.json`. El registro de URLs también suma una ruta de Dispositivos que ya faltaba en `development`.

## Verificación

Todo se corrió en local; CI y la aceptación de QA siguen pendientes.

- Se observó RED antes del cambio en los tests nuevos de edad (3 más 1 por el texto «años»), registros erróneos backend (4), registros erróneos front (5 más 2 por las marcas tras guardar), vista previa y documentación (5) y catálogo (2 backend y 2 front).
- `pytest src/backends/celiaquia`: 1081 pasaron. Fallan 3 de `test_listados_sin_n_mas_1` (admin): fallan igual sobre `origin/development` limpio en el mismo entorno, así que no son de este cambio.
- Vitest de `apps/celiaquia` y `packages/api`: 297 pasaron. `tsc` y ESLint sin errores.
- El esquema OpenAPI regenerado coincide con el commiteado.
- Recorrido en navegador (Orca), con base MySQL sintética y build de producción del front:
  - Alta con Excel: la vista previa apareció sola y habilitó «Crear expediente».
  - Fila con «ARGENTINA», «F/M» y nombres de municipio y localidad: quedaron preseleccionados.
  - Fila con responsable adulto más joven: al guardar se crearon los legajos y la fila salió de la lista.
  - Fila con responsable de 14 años: mensaje legible y fecha del responsable marcada.
  - Archivo subido: visible sin recargar.
  - Comentario ANSES con respuesta precargada, elegida con teclado: guardado. El diálogo se revisó también en móvil.
- Durante ese recorrido apareció un caso que los tests no cubrían: la localidad del responsable no se preseleccionaba. Se corrigió y se agregó su test.
- El 17/12 se repitió el recorrido después de corregir las marcas: en la fila con responsable de 14 años, antes de guardar estaba marcado «Municipio»; al guardar, el municipio se resolvió por nombre y quedó marcada solo la fecha del responsable, con el texto «años».
- El ancho de la lista de respuestas se verificó en Orca (escritorio, móvil y teclado) con el componente real y el catálogo real cargado en la caché, sin backend.
- Capturas del recorrido: carpeta [`capturas/3004/`](capturas/3004/).
- Pendiente: la prueba de QA en homologación.
