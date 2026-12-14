# Cambio: PDF e importación de preguntas en Cursos

## Comportamiento

En Materiales se puede adjuntar un PDF de hasta 5 MB o indicar un enlace a un PDF externo. Los videos se incorporan por enlace. La vista previa permite descargar el PDF con el permiso de consulta de Cursos. Los adjuntos se guardan con el borrador y quedan fuera de las rutas públicas de archivos. El formulario explica junto a cada campo qué se espera.

Una respuesta correcta se representa con selección simple y dos o más con selección múltiple. La vista previa muestra el tipo y los controles de cada pregunta. El editor importa archivos JSON con el formato del ejemplo descargable de SISOC o con el formato del constructor FCH. La importación agrega preguntas al formulario para revisión y usa el guardado normal del borrador. Las preguntas existentes se conservan.

## Migración y reversión

Requiere revisión técnica por la migración `0002_cursopdf` y la ruta de descarga con permisos. La migración crea una tabla para los adjuntos. La edición guarda conjuntamente los materiales y los PDF, y conserva el formato anterior de materiales con enlace. El máximo por archivo es 5 MB y los adjuntos se consultan únicamente al descargarlos.

Si se revierte el código después de guardar adjuntos, conservar la tabla y exportar o convertir los PDF guardados antes de pasar esos cursos a la versión que solo admite enlaces. Revertir la migración elimina la tabla de adjuntos y requiere respaldar los archivos primero. Las preguntas importadas usan el formato existente y siguen disponibles como preguntas editables.
