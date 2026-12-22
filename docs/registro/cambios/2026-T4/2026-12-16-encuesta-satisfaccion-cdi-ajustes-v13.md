# Cambio: ajustes de la Encuesta de satisfacción de CDI a la especificación v1.3 (210SatisfaccionCDI)

## Alcance
Se alinea el formulario público con la especificación v1.3 del área (PFPI / SIMEPI, 25/11/2026), después de #3003.

- `src/frontends/apps/sisoc/src/encuestaCdi/`: formulario, textos y tests.
- `src/backends/cdi/centrodeinfancia/services_encuesta_satisfaccion.py`: validación y guardado del comentario.

## Comportamiento
- **Comentarios (RF-12, VAL-06, T-05):** vuelve el campo opcional de hasta 1000 caracteres, con el aviso de no escribir nombres ni datos personales y el contador «Quedan N caracteres». El servidor quita etiquetas HTML y espacios de los extremos; vacío se guarda como nulo.
- **Presentación y privacidad (T-01, T-02):** vuelven los textos aprobados por el área.
- **Error del servidor al enviar (T-15):** el mensaje se muestra arriba de «Enviar» y se conserva lo respondido. Antes reemplazaba el formulario.
- **Preguntas (sección 3, paso 6):** se habilitan al elegir la sala. Si después se cambia el centro, lo respondido se conserva.
- **Listas que no cargan:** si falla la carga de departamentos, centros o salas, se avisa y se ofrece «Reintentar». Antes la lista quedaba vacía sin explicación. Este texto no está en la sección 7.8: lo tiene que validar el área.

## Decisión
- **El comentario es un pedido del área.** `c992834a7` lo había quitado para no recibir datos personales en una respuesta que no se puede editar ni borrar. La especificación lo pide con prioridad 1 y contempla ese riesgo en la sección 9.1: aviso en pantalla y anonimización en el procesamiento. No quitarlo sin acuerdo del área.

## Sin cambios
- Salas ofrecidas, nombres y códigos; las 15 preguntas; modelo, migraciones y permisos. La columna `comentarios` ya existía en la tabla, la vista y la descarga.

## Verificación
- `pytest src/backends/cdi/centrodeinfancia/tests -k encuesta` en SQLite: 92 pasan y 3 se saltean (MySQL).
- `vitest` de `src/frontends/apps/sisoc/src/encuestaCdi/App.test.tsx`: 19 pasan.
- `tsc`, `eslint`, `black` y `pylint` sobre lo tocado: sin observaciones.
