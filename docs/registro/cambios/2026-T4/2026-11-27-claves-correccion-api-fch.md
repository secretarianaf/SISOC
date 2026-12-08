# Cambio: Claves de corrección en el detalle de Cursos

El GET de detalle de FCH entrega `correctas` en cada pregunta con los índices
de las opciones, contados desde 1. El catálogo mantiene su respuesta de
resumen y los dos endpoints requieren la API key autorizada para FCH.

La migración completa las publicaciones anteriores cuyo borrador coincide
con la versión publicada. Si había cambios pendientes, devuelve
`correctas: null` hasta volver a publicar. Así se evita que las claves
de un borrador se apliquen a preguntas publicadas de otra versión.

Requiere revisión técnica por la migración de datos y la exposición de las
claves al servidor autorizado de FCH. Para revertir, restaurar el código
anterior y ejecutar la reversión de la migración. El proceso retira
`correctas` de las versiones publicadas y conserva las respuestas del borrador.


## Verificación

Pasaron nueve pruebas focalizadas. Cubren autenticación, claves simples y
múltiples, cambios pendientes y completado y reversión de publicaciones anteriores.
