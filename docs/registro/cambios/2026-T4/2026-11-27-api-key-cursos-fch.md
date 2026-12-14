# Cambio: API key de FCH en catálogo y detalle de Cursos

## Alcance

Los dos GET de Cursos requieren `Authorization: Api-Key <clave>`. Aplican el mismo permiso `HasAPIKey` que VAT, por lo que la clave existente de FCH funciona en ambos recursos. El permiso acepta cualquier API key válida del ambiente y respeta revocaciones y vencimientos.

## Evidencia de la integración anterior

El curso identificado en la documentación existente es Proyecto de vida y economía personal, vinculado al tablero Becas Progresar. El tablero lee datos agregados y su código no asocia una API key con ese curso. Las claves de integración se administran en el admin de Django. La base conserva prefijos y hashes. El valor original lo conserva el consumidor.

## Revisión y reversión

Requiere revisión técnica por el cambio de permisos. La reutilización de credenciales usa los registros existentes de cada ambiente.


## Verificación

Pasaron nueve pruebas de publicación y permisos en Docker local. Cubren los dos GET con claves válidas y con una clave ausente, inválida, revocada o vencida.
