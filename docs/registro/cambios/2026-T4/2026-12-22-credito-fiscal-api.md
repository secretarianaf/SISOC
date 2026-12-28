# Integración de Crédito Fiscal con SISOC

La comunicación entre servidores usa HTTPS. Cada ambiente comparte una clave
aleatoria exclusiva de al menos 32 bytes generada por el operador. Se configura
en CDI y VAT como `CREDITO_FISCAL_API_KEY` y en Crédito Fiscal como
`SISOC_API_KEY`. Mantenerla fuera del repositorio. Vacía o de menos de 32
caracteres deshabilita el acceso con esa credencial. No registrarla como
clave general de Django REST Framework.

## Contrato y permisos

- Con `TICKETERA_ENABLED=true`, la clave habilita POST a
  `/api/ticketera/auth/verificar/` y `/api/ticketera/auth/cambiar-password/`.
  Se registra el origen remoto `credito_fiscal` y se omiten los datos de CDI.
  El alta, la edición y el pedido de restablecimiento de Ticketera continúan
  reservados a sus clientes. La recuperación usa la página `/password_reset/`.
  Esta clave no opera sobre cuentas staff ni superusuario: responde como ante
  credenciales inválidas.
- POST a `/api/vat/credito-fiscal/institucion/` exige la clave exclusiva en la
  cabecera `Authorization` con esquema `Api-Key`. Recibe `cue` como cadena.
  Devuelve CUE, nombre y provincia de un único centro activo. Usa el CUE actual
  o, si falta, el código exacto del centro. Conserva ceros y anexos. Devuelve
  404 con código `cue_no_disponible` si no hay coincidencia inequívoca.
- Con `usuario_id` tomado del vínculo autenticado por el backend consumidor,
  agrega `referente_vat` y `ofertas` publicadas con nombre y ciclo lectivo.
  Crédito Fiscal comprueba la representación activa antes de pedir este detalle.
  El rol VAT es informativo. INET conserva la autorización de acceso.
  VAT no acredita inscripción en RFIETP ni define especialidades oficiales.

## Activación

Desplegar primero ambas verticales de SISOC. Configurar en Crédito Fiscal
`SISOC_BASE_URL` con el origen HTTPS, `SISOC_AUTH_ENABLED=true`,
`SISOC_SOURCE=credito_fiscal` y, tras comprobar la cobertura de CUE y las
representaciones locales, `SISOC_VAT_ENABLED=true`. Mantener desactivadas ambas
opciones en el sandbox ficticio. No se agregan tablas ni migraciones.

## Verificación

Pruebas de Ticketera y VAT con SQLite y pruebas del consumidor con PostgreSQL.
Se verificaron identificación, autenticación, consulta de ofertas y cambio de
clave entre los dos backends locales con TLS y datos ficticios.
