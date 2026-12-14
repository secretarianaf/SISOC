# Evaluación de la DDJJ al guardarla en PAS

## Alcance

El servicio `src/backends/pas/pas/services/ddjj_service.py` evalúa las respuestas
de cada nueva DDJJ válida. La migración `0011_aviso_ddjj_incumplida` incorpora
el aviso «No cumplió DDJJ» al catálogo de PAS con el código 57.

## Comportamiento

Con resultado OK, se conservan el estado y los avisos de la persona. Con
resultado MAL, se aplica el estado Suspendido con el aviso «No cumplió DDJJ».
Como en el circuito de cruces, el cambio registra el estado y los avisos
anteriores en el historial. La DDJJ y la suspensión se guardan en la misma
transacción. Si el titular ya está en Baja, una presentación válida se guarda
y consume la invitación sin modificar el estado, los avisos ni su historial.
La evaluación aplica a las nuevas presentaciones.

Las respuestas aplicables y sus efectos se describen en la
[guía de PAS](../../../implementaciones/pas.md).

## Verificación

Las pruebas cubren ambos resultados, Mi Argentina, las preguntas anidadas de
cada bloque, las dos preguntas generales y el historial de estado.
Pasaron 73 pruebas de DDJJ y del servicio de personas en SQLite. La carga del
aviso se verificó ejecutando la función de la migración en la base de pruebas.

La regresión de Baja reproduce el cambio indebido a Suspendido antes de
la corrección. Después del ajuste, pasan las 36 pruebas del módulo de DDJJ
en el contenedor local con SQLite.
