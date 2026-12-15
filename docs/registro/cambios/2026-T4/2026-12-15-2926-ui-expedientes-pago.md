# Nuevo diseño de las pantallas de Importar Expedientes (#2926)

## Qué cambia

Es solo un cambio visual de las cuatro pantallas de expedientes de pago
(listado, detalle del lote, subida de un lote y fechas de acreditación), en las
pantallas Django y en las React. Se usa el mismo diseño que la carga masiva de
preinscriptos de CDF (#3024):

- **Listado:** los lotes van en una tarjeta «Lotes importados» con su cantidad.
  El tipo de lote y el estado de la importación se muestran como etiquetas, y
  los registros válidos y con errores como contadores. Usuario y fecha pasan a
  la celda del archivo («Subido el … por …») y ya no se pueden ordenar. La
  descarga queda como un botón con ícono.
- **Detalle:** una tarjeta del lote destaca el tipo de lote y el período (con
  su estado abierto o cerrado), los tres contadores y, al pie, las acciones:
  eliminar o deshacer a la izquierda, y actualizar fechas o completar la
  importación a la derecha. Los errores van en otra tarjeta con la búsqueda por
  fila y una tabla de Fila y Error. Se quita la columna Archivo, que repetía el
  mismo lote en todas las filas, y el botón «Resetear» de esa búsqueda (Escape
  ya limpia la búsqueda).
- **Subida de un lote:** tres pasos (descargar la planilla, subir el archivo,
  revisar y completar) con una zona para arrastrar el archivo, que muestra su
  nombre y tamaño. El botón pasa a decir «Subir y validar» y se agrega
  «Cancelar», que vuelve al listado.
- **Fechas de acreditación:** dos pasos (preparar el archivo y subirlo), con la
  misma zona de subida y «Cancelar», que vuelve al detalle del lote.

## Decisiones

- Sin cambios funcionales: views, formularios, sus campos, URLs, permisos,
  confirmaciones y las condiciones de cada acción siguen iguales. En Django,
  `form|crispy` se reemplaza por la impresión de cada campo del mismo
  formulario. En React no cambian los handlers, los endpoints ni la API.
- Se reutiliza `cdf.css`, como CDI. Los ajustes del módulo van en
  `importarexpediente/static/custom/css/importarexpediente.css`. La zona de
  subida no necesita script: el input cubre la zona.
  `importarexpedienteArchivo.js` solo muestra el nombre del archivo.
- En React el título de la tarjeta es «Detalle del lote» con la descripción
  del lote debajo, porque la API no envía el número de expediente. Agregarlo
  cambiaría la API.

## Despliegue

Sin migraciones, permisos ni settings nuevos. Agrega dos archivos estáticos al
módulo (`collectstatic`).
