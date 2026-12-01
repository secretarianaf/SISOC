# Cambio: actualizar react-router-dom por vulnerabilidades altas

## Alcance

El job `frontend` de `.github/workflows/frontend-v2.yml` fallaba en
`npm audit --omit=dev --audit-level=low` por dos avisos altos de `react-router`
7.0.0 a 7.18.4, que llega como dependencia de `react-router-dom`:

- GHSA-2rq8-3rm6-2w8f: denegación de servicio por expansión del manifiesto de rutas en SSR.
- GHSA-qhgm-jj2j-75wj: contaminación de prototipo en el deserializador `turbo-stream` incluido.

Ambos se corrigen en `react-router` 7.18.5. Se fijó `react-router-dom` en
7.18.5 (la versión corregida más baja) en `src/frontends/apps/celiaquia`,
`src/frontends/apps/inet`, `src/frontends/apps/vpsl` y
`src/frontends/packages/ui`, y se regeneró `src/frontends/package-lock.json`
con Node 22.14.0 (la versión de `src/frontends/.nvmrc`).

## Comportamiento

Sin cambios visibles: es una versión de parche dentro de 7.18. Las apps usan
el ruteo en el navegador, no SSR. Queda una sola copia de `react-router` y
`react-router-dom` en la raíz del workspace, compartida por las apps y `@sisoc/ui`.

## Verificación

Local, en un contenedor `node:22.14.0` con `npm ci`:

- `npm audit --omit=dev --audit-level=low`: 0 vulnerabilidades.
- `npm ls react-router react-router-dom`: una sola versión 7.18.5, deduplicada.
- `npm run lint`, `npm run typecheck` y `npm run build`: sin errores.
- `npm run test`: 2189 tests pasan; un archivo falló al cargar en el
  contenedor sin tests fallidos. La CI del PR es la verificación de referencia.

Los tests e2e de Playwright y los contratos OpenAPI corren solo en la CI.
