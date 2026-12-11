# Límite de solicitudes de la DDJJ PAS en Nginx

## Alcance

Las referencias de Nginx de producción, homologación y QA configuran un
límite dedicado para `/pas/ddjj/formulario/` que abarca el formulario y sus
consultas y envíos en v1 y v2.

## Comportamiento

El proxy admite 20 solicitudes por segundo por IP y una ráfaga de 200
solicitudes excedentes sin demora. Al superar la ráfaga devuelve `429`.
La zona es independiente de los límites generales y de administración.
El enlace se consume al guardar la DDJJ completa.

## Verificación

El contrato de Nginx en Docker comprueba la sintaxis y el enrutamiento de
las referencias, el rechazo de una ráfaga y el acceso a una ruta ajena
desde la misma IP. Pasaron los cinco tests de contrato, con Nginx en
contenedores aislados para los tres entornos. La
[referencia operativa](../../../operacion/nginx/README.md)
describe el alcance de la configuración versionada.
