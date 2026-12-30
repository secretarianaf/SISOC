# Bloqueo de presentaciones de rendiciones desde la PWA (#3043)

## Alcance

La API móvil acepta la presentación de rendiciones en elaboración y a subsanar. Si la rendición está en revisión o finalizada, responde con un conflicto y devuelve el estado actual. El endpoint bloquea la fila antes de que el servicio valide el estado, para que dos envíos simultáneos no puedan presentar dos veces.

## Comportamiento

Un rechazo conserva la etapa, el subestado y los datos de última modificación, y no crea un registro de auditoría. La API de detalle indica si la acción de presentar está habilitada. La PWA de Espacios Comunitarios usa ese dato para mostrar u ocultar el botón. Con una API anterior, mantiene el criterio por estado.

## Verificación

Las pruebas de backend cubren los rechazos para rendiciones finalizadas y en auditoría, la preservación del registro y la presentación habitual. La PWA cubre el permiso explícito y la compatibilidad con la API anterior.
