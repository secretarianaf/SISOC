# Cambio: el tablero de Celiaquía reconoce el estado FINALIZADO

## Alcance

El PR #3063 sumó el estado de expediente `FINALIZADO`, posterior a `CRUCE_FINALIZADO`, y la constante `ESTADOS_POST_CRUCE` en `celiaquia/models.py`. El tablero "Celiaquía Seguimiento" solo trataba `CRUCE_FINALIZADO` como terminado, así que un expediente finalizado se contaba como "En proceso" y en la tabla aparecía el código crudo.

- **Service (`tablero_service/impl.py`):** `expProc` excluye los estados de `ESTADOS_POST_CRUCE` en lugar de una constante propia. Así el tablero sigue la definición del modelo.
- **Pantalla Django (`tablero_celiaquia.js`):** el mapa `EST` suma "Finalizado". Al filtrar por un expediente, `FINALIZADO` cuenta como terminado, igual que en el service.
- **Pantalla React (`TableroScreen.tsx`):** el mismo cambio.

## Comportamiento

En la tarjeta "Expedientes", los expedientes finalizados pasan de "En proceso" a "Cruce finalizado". En la tabla y en el selector de expedientes, el estado se lee "Finalizado". No cambia el diseño ni ningún otro conteo.

## Verificación

- `test_tablero_celiaquia.py`: un expediente en `FINALIZADO` cuenta en `exp` y no en `expProc`.
- `TableroScreen.test.tsx`: con un expediente finalizado elegido, el aviso dice "Finalizado" y la tarjeta muestra "Cruce finalizado: 1, En proceso: 0".
- Siguen pasando las pruebas de `celiaquia` y `kernel`.

## Limitaciones

Se usaron solo datos de prueba. No hubo publicación ni despliegue.
