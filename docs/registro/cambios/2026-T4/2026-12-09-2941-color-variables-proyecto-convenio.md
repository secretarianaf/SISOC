# Color de las variables del Proyecto de Convenio (#2941)

## Alcance

Se quitó el color rojo de marcado de las variables del Word base de Legales. El ajuste está en la plantilla del Proyecto de Convenio de Admisiones, que también se usa para generar el PDF.

## Comportamiento

Los valores del formulario y del Informe Técnico aparecen con el color del texto del documento. Se conserva el formato de la plantilla, incluidos los párrafos opcionales, las tablas y la marca de agua de borrador. Los archivos generados anteriormente conservan su formato hasta que se regeneren mediante el flujo existente.

## Verificación

La prueba de generación verifica que el Word final no contenga texto con el color rojo de marcado. La suite de Legales en React verifica la carga de localidades al cambiar de provincia.
