# Filtro de disponibilidad para inscripciones en el buscador VAT

## Alcance

Se incorpora el parámetro opcional `disponible_para_inscripcion` en
`GET /api/vat/cursos/buscar/` para que una plataforma externa pueda consultar
cursos con opciones vigentes de inscripción.

## Comportamiento

- Con `true`, cada curso tiene al menos una comisión activa y no vencida con
  vacantes de inscripción o lugares disponibles en una lista de espera habilitada.
- Las comisiones sin vacantes de inscripción ni de espera, cerradas, suspendidas
  o vencidas se excluyen de la respuesta. El total y la paginación reflejan los
  resultados filtrados.
- La ocupación se calcula con los estados de inscripción definidos en
  `src/backends/vat/VAT/services/inscripcion_service.py` y las inscripciones en
  espera vigentes. Una inscripción eliminada no ocupa vacantes.
- Si se omite el parámetro o se envía `false`, se conserva el comportamiento
  previo del buscador. La acción de cursos prioritarios no incorpora el filtro.
- La inscripción vuelve a comprobar la disponibilidad al confirmarse.

El cambio sigue el patrón de filtros opcionales y precarga de comisiones del
`CursoViewSet.buscar`, sin agregar modelos, dependencias ni permisos.

## Referencias

- `src/backends/vat/VAT/api_views.py`
- `src/backends/vat/VAT/tests.py`
- `docs/vat/documento-funcional-api-vat-planes-centros-cursos-comisiones.md`
- `docs/api/postman/SISOC APIs.postman_collection.json`

## Verificación

Se ejecutaron las pruebas del buscador y cursos prioritarios con pytest y SQLite
en un contenedor aislado. Resultado: 10 pruebas aprobadas. Black formateó los
archivos Python modificados. La colección Postman tiene JSON válido y el
verificador de rutas de documentación informó 0 referencias rotas.

Pylint informó cuatro observaciones en los métodos preexistentes de validación
y creación de inscripciones, fuera de las líneas modificadas. No se ejecutaron
pruebas sobre MySQL ni se desplegó el cambio.
