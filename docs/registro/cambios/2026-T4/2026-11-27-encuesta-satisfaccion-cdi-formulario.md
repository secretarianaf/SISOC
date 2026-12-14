# Cambio: formulario público de la Encuesta de satisfacción de CDI (210SatisfaccionCDI)

## Alcance
Tercera parte de la encuesta pública y anónima de satisfacción de familias de CDI: la página que abren las familias desde el QR o la URL acortada. Usa la API de `docs/registro/cambios/2026-T4/2026-11-27-encuesta-satisfaccion-cdi-api.md`.

- `src/frontends/apps/sisoc/encuesta-cdi.html` y `src/frontends/apps/sisoc/src/encuestaCdi/`: el formulario en React con el theme del DS SISOC (`getTheme` de `@sisoc/ui`).
- `src/frontends/apps/sisoc/vite.config.ts`: segunda página de entrada del build (`encuesta-cdi.html`).
- `src/backends/cdi/centrodeinfancia/web_preview_encuesta_satisfaccion.py` y su registro en `src/backends/kernel/core/react_activation.py`: sirve la página en `/centrodeinfancia/encuesta-satisfaccion/`.
- `src/backends/cdi/centrodeinfancia/views_encuesta_satisfaccion.py`: dos páginas nativas mínimas, la de la misma URL (T-15, sin React) y la de un enlace mal escrito (T-16, con estado 404).
- `src/backends/config/middlewares/csp.py`: habilita Cloudflare Turnstile solo en las rutas de la encuesta.

## Decisiones
- **Segunda página del build de `apps/sisoc`, no una app nueva.** La app SISOC pesa 2,6 MB en un solo archivo, y la especificación pide menos de 500 KB para la página inicial (RNF-05). Vite separa en un archivo aparte lo compartido (React), así que la encuesta carga ese archivo y el suyo: unos 210 KB transferidos, con las dos fuentes Roboto. Una app aparte, como la DDJJ de PAS, habría requerido cambios en el Dockerfile, en el compose de deploy, en `settings.py` y en el registro de builds; esta opción usa el build que ya se copia a todas las imágenes. Propuesta del agente.
- **Fuentes sin sesión.** El CSS del build referencia las fuentes en `/v2/sisoc/assets/`, que exige sesión y redirige al login: `centrodeinfancia.web_preview` reescribe esas rutas en los CSS que sirve, igual que en el `index.html`.
- **Ruta nativa de respaldo.** Como todas las entradas React, la URL tiene una vista nativa: si React está apagado o falta el build, muestra el texto T-15 («La encuesta no está disponible…»).
- **CSP acotada.** El script y el iframe de `https://challenges.cloudflare.com` se permiten solo bajo `/centrodeinfancia/encuesta-satisfaccion/`, igual que la excepción existente de `/admin/`.

## Comportamiento
- **Presentación:** texto T-01, aviso de privacidad T-02 y botón «Comenzar».
- **Formulario:** jurisdicción, departamento e institución en cascada (al cambiar un nivel se vacían los de abajo); la institución admite búsqueda por texto; el código de institución se completa solo, de solo lectura; la sala ofrece solo las salas del CDI. Las 15 preguntas van agrupadas en sus tres secciones con la instrucción T-04; solo P13 ofrece «No brinda alimentación». No se ofrece un campo de texto libre: así se evita recibir identificadores escritos por las familias que quedarían en una respuesta inmutable. Una barra muestra el avance (RF-13).
- **Celular primero:** en pantallas angostas las opciones de cada pregunta van apiladas, sin desplazamiento horizontal desde 320 px; desde tablet van en fila. Toda la fila de cada opción es tocable, con al menos 44 px de alto.
- **Envío:** si falta algo, no se envía y aparece T-07, con «Elija una opción» junto a cada campo faltante. Cada error del servidor muestra su texto aprobado (T-07 a T-15) arriba del botón «Enviar», sin borrar lo respondido; si el CDI ya no está disponible se vacía solo la institución (T-12) y si los datos del centro no coinciden, los tres selectores (T-13). Con la página vencida (T-10) aparece «Volver a cargar»; con la encuesta ya enviada (T-11) no se puede reenviar. Sin conexión aparece T-14. Después de cada intento fallido se pide un captcha nuevo, porque Turnstile valida cada token una sola vez.
- **Agradecimiento:** T-06 con el comprobante de 8 caracteres y sin botones.
- **Aspecto del nuevo front:** el mismo encabezado (logo de SISOC, textura y línea ámbar) y pie (Ministerio) que las pantallas con `V2Layout` de `@sisoc/ui`, sin menú ni usuario porque no hay sesión (`src/frontends/apps/sisoc/src/encuestaCdi/Marco.tsx`); la presentación y el avance van en el panel de marca como el encabezado de Itinerarios de Ver para ser libres. Tipografía Roboto.
- **Modo:** arranca en claro y se cambia con el botón de la luna; se recuerda con la misma clave que el resto de las apps v2 (`app.theme`).
- **Captcha:** Turnstile en modo «solo si hace falta interactuar»: verifica en segundo plano y aparece únicamente si necesita un clic, con el modo de la página y a todo el ancho. En local, con las claves de prueba, Cloudflare muestra su aviso «Solo para pruebas» cuando el widget se ve; con las claves reales no.
- **Textos:** los textos de la sección 7.8 están en `src/frontends/apps/sisoc/src/encuestaCdi/textos.ts`, El texto de presentación y privacidad se ajustó para explicar la captura de esta versión.

El aviso público distingue entre no solicitar nombre, documento o sesión y sí usar datos técnicos y obtener reportes con acceso restringido. No cambian las 15 preguntas ni el comprobante.

## Verificación
- `vitest` de `src/frontends/apps/sisoc/src/encuestaCdi/App.test.tsx`: 13 pasan (presentación, envío completo con el cuerpo y el CSRF, P13, faltantes, cada error del servidor y el reinicio del captcha).
- Suite completa de `apps/sisoc` (`vitest run --project sisoc`): 2001 tests en 206 archivos, todos pasan. Corrida en paralelo con un reinicio de Docker, Vitest no llega a arrancar sus procesos («failed to find the runner»): es del entorno local, no de los tests.
- `eslint` y `tsc --noEmit` de `apps/sisoc`: sin observaciones.
- Capturas con Chrome (Playwright) contra el entorno local: sin desplazamiento horizontal a 320 px (claro), 360 px (oscuro) y 1280 px; en escritorio las cinco opciones de cada pregunta entran en una fila.
- `npm run build -w @sisoc/sisoc`: la encuesta pesa 336 KB (107 KB comprimido) más el archivo compartido de React, 194 KB (61 KB comprimido).
- Django: tests de la página nativa, el enlace mal escrito, la CSP solo en la encuesta y la entrada React con un build de prueba, en `src/backends/cdi/centrodeinfancia/tests/test_encuesta_satisfaccion_api.py`; `src/backends/kernel/tests/test_react_activation.py` con la página de la encuesta en el build de prueba.

- Ajuste sin texto libre: RED en el endpoint (antes aceptaba el comentario, HTTP 201) y en el formulario (mostraba el campo). Después pasaron 92 pruebas de backend en SQLite (3 MySQL omitidas), las 14 pruebas React y el build. En Orca se abrió el formulario por teclado, se completaron los selectores y las 15 preguntas, y con Turnstile de prueba se obtuvo el comprobante. La única respuesta de la base sintética conservó el comentario nulo. Se revisaron escritorio y 390 px, sin comprobar infraestructura real.
