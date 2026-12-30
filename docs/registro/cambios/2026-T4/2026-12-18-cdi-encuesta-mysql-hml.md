# Cambio: encuesta CDI en homologación con MySQL restringido

## Alcance

En [el despliegue de homologación](https://github.com/secretarianaf/SISOC/actions/runs/50168910229)
MySQL rechazó la creación de triggers por el binlog (1419). Se adapta la migración
`centrodeinfancia.0059_encuesta_satisfaccion_mysql` porque una posterior no podría
ejecutarse mientras esta falle. Las instalaciones que ya la aplicaron no la repiten.

## Comportamiento

Solo en `ENVIRONMENT=homologacion` se conservan los triggers existentes de la tabla
y se intenta crear cada faltante. Ante 1419 se advierte qué trigger falta y se
continúa. La vista de descarga sigue siendo obligatoria. No se modifican permisos
ni variables del servidor. Producción y QA siguen fallando ante 1419.

La protección del modelo Django se mantiene, pero sin triggers las escrituras
directas pueden editar o borrar respuestas. No usar este entorno para certificar
inmutabilidad en MySQL. Al resolver los permisos, un administrador debe instalar
los triggers faltantes con las definiciones de 0059 y verificar UPDATE y DELETE
en information_schema.TRIGGERS; migrate no repite una migración aplicada.

## Verificación

- Pruebas locales de encuesta CDI con SQLite: 95 pasaron, 3 exclusivas de MySQL omitidas.
- MySQL 8.4 aislado con binlog activo, confianza desactivada y usuario sin SUPER:
  la operación de 0059 emitió dos advertencias y permitió consultar las 51 columnas
  de la vista sobre una tabla sintética. Con entorno prd propagó 1419.
- No se ejecutó el despliegue con este cambio ni se modificó una base compartida.
