# API de Cursos para FCH

Ambos GET consultan cursos publicados en SISOC. Desde el servidor de FCH, enviar `Authorization: Api-Key <clave de FCH>`. Usar el dominio del ambiente correspondiente en lugar de `localhost:8001`.

## Reutilizar la clave de VAT en HML y PRD

Desde el servidor de FCH, enviar la misma clave completa que ya usa para VAT en el ambiente correspondiente. SISOC aplica el mismo permiso `HasAPIKey` que usa VAT y valida la clave contra el registro existente en la base del ambiente.

Después del despliegue, verificar un `200` en el catálogo y en el detalle de un curso publicado con esa clave. Una clave ausente, inválida, revocada o vencida produce un `403`.

## GET catálogo

```text
GET http://localhost:8001/api/cursos/
GET http://localhost:8001/api/cursos/?programa=pas
```

Lista los cursos que tienen una versión publicada. El filtro `programa` es opcional. Con `activo: false`, FCH debe ocultar el curso del catálogo e impedir nuevas inscripciones. Las personas ya inscriptas pueden continuar usando el detalle y los archivos publicados. Al mostrarlo otra vez, SISOC devuelve `activo: true`.

```json
{
  "total": 1,
  "cursos": [
    {
      "id": 12,
      "programa": "pas",
      "titulo": "Comunicación efectiva",
      "descripcion": "Introducción a la escucha activa.",
      "puntos": 40,
      "activo": true,
      "publicado_en": "2026-11-27T17:00:00Z"
    }
  ]
}
```

## GET detalle

```text
GET http://localhost:8001/api/cursos/12/
```

Devuelve el curso publicado para el ID indicado. `correctas` enumera las opciones correctas desde 1 y se usa en el servidor de FCH para corregir la evaluación. Una publicación anterior con cambios pendientes puede devolver `correctas: null` hasta que se vuelva a publicar.

```json
{
  "id": 12,
  "programa": "pas",
  "titulo": "Comunicación efectiva",
  "descripcion": "Introducción a la escucha activa.",
  "puntos": 40,
  "activo": true,
  "presentacion": "Bienvenida al curso.",
  "objetivos": ["Identificar prácticas de escucha activa."],
  "recorrido": ["Lectura", "Evaluación"],
  "video_integrador": null,
  "materiales": [
    {
      "id": "115e9276-7446-4a89-bbd4-f9a93a1f3cab",
      "titulo": "Guía de lectura",
      "tipo": "pdf",
      "descripcion": "Conceptos y ejemplos.",
      "url": "https://example.org/guia.pdf",
      "pdf_adjunto": false
    }
  ],
  "evaluacion": {
    "minimo_aciertos": 1,
    "preguntas": [
      {
        "id": "2b790629-20b5-4f73-870a-58e1cb862d81",
        "enunciado": "¿Qué práctica facilita la escucha activa?",
        "opciones": ["Confirmar lo que se entendió", "Interrumpir"],
        "tipo": "simple",
        "correctas": [1]
      }
    ]
  },
  "publicado_en": "2026-11-27T17:00:00Z"
}
```

## Diccionario de campos

### Parámetros de consulta

| Parámetro | Tipo | Valores y uso |
|---|---|---|
| `programa` | Texto opcional | `pas` (PAS), único programa disponible hoy. Omitirlo para listar todos los programas. |
| `id` | Entero positivo | ID del curso en la ruta de detalle. Tomarlo del catálogo. Los IDs pueden tener saltos. |

### Catálogo

| Campo | Tipo | Valores y significado |
|---|---|---|
| `total` | Entero | `0` o mayor. Cantidad de cursos incluidos en la respuesta, después del filtro. |
| `cursos` | Lista de objetos | Un resumen por curso publicado, ordenado por ID. `[]` si no hay resultados. Cada resumen contiene los campos de la tabla siguiente. |

### Datos comunes del curso

Estos campos aparecen en cada elemento de `cursos` y en la raíz del detalle.

| Campo | Tipo | Valores y significado |
|---|---|---|
| `id` | Entero positivo | Identificador estable del curso. |
| `programa` | Texto | `"pas"`. |
| `titulo` | Texto | Nombre publicado del curso. |
| `descripcion` | Texto | Descripción breve publicada. |
| `puntos` | Entero | `0` o mayor para PAS. Valor del curso en Formación PAS. |
| `activo` | Booleano | `true` si se muestra en el catálogo y admite nuevas inscripciones. `false` si está oculto. |
| `publicado_en` | Texto de fecha y hora | Fecha de la última publicación en formato ISO 8601, por ejemplo `"2026-11-27T17:00:00Z"`. |

### Campos adicionales del detalle

| Campo | Tipo | Valores y significado |
|---|---|---|
| `presentacion` | Texto | Introducción al curso. |
| `objetivos` | Lista de textos | Un objetivo por elemento, en el orden publicado. |
| `recorrido` | Lista de textos | Etapas del curso, en orden. `[]` si no se cargaron etapas. |
| `video_integrador` | URL o `null` | Enlace a un video de cierre o síntesis. `null` si no se cargó. |
| `materiales` | Lista de objetos | Materiales en el orden publicado. `[]` si no se cargaron. |
| `evaluacion` | Objeto | Contiene el mínimo de aciertos y las preguntas publicadas. |
| `evaluacion.minimo_aciertos` | Entero | `0` sin preguntas. Con preguntas, entre `1` y la cantidad de preguntas. Si no se definió un mínimo, se calcula el 60 % redondeado hacia arriba. |
| `evaluacion.preguntas` | Lista de objetos | Preguntas en el orden publicado. `[]` si no se cargaron. |

### Cada material de `materiales`

| Campo | Tipo | Valores y significado |
|---|---|---|
| `id` | Texto UUID | Identificador del material. |
| `titulo` | Texto | Nombre del material. |
| `tipo` | Texto | `"pdf"` o `"video"`. |
| `descripcion` | Texto | Descripción del material. `""` si no se cargó. |
| `url` | URL o `null` | Enlace HTTP o HTTPS al material externo. `null` cuando el PDF está adjuntado en SISOC. |
| `pdf_adjunto` | Booleano | `true` si el PDF está adjuntado en SISOC. `false` si el recurso se cargó por enlace. |

### Cada pregunta de `evaluacion.preguntas`

| Campo | Tipo | Valores y significado |
|---|---|---|
| `id` | Texto UUID | Identificador de la pregunta. |
| `enunciado` | Texto | Pregunta que se muestra a la persona que cursa. |
| `opciones` | Lista de textos | Dos o más opciones distintas, en orden. La primera ocupa la posición `1`. |
| `tipo` | Texto | `"simple"` para una respuesta correcta. `"multiple"` para dos o más. |
| `correctas` | Lista de enteros o `null` | Posiciones correctas, sin repetir y contadas desde `1`. Ejemplos: `[2]` y `[1, 3]`. `null` indica que una versión anterior todavía requiere republicarse para incluir la clave. Usar este campo en el servidor de FCH. |

## Respuestas HTTP

| Estado | Cuándo ocurre | Respuesta |
|---|---|---|
| `200 OK` | Consulta válida. | El objeto JSON del catálogo o del detalle. Un catálogo vacío devuelve `{"total":0,"cursos":[]}`. |
| `400 Bad Request` | El filtro `programa` no está reconocido. | `{"error":"programa_invalido"}` |
| `403 Forbidden` | La API key falta, es inválida, está revocada o vencida. | Acceso denegado. |
| `404 Not Found` | El ID consultado no existe o el curso nunca se publicó. | `{"error":"curso_no_encontrado"}` |
