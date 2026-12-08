# Cambio: Prefijo externo de la API de Cursos

El catálogo y el detalle de Cursos pasan a `GET /api/cursos/` y
`GET /api/cursos/<id>/`, siguiendo el prefijo por módulo de las
integraciones externas de SISOC, como VAT y Ticketera.

Actualizar las solicitudes de demostración que usaban el prefijo anterior.
La autenticación sigue usando `HasAPIKey` y las respuestas conservan su
estructura. El [contrato de FCH](../../../integraciones/cursos_fch_api_local.md)
incluye las URLs vigentes, ejemplos y diccionario de campos.
