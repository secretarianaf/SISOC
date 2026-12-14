# Cambio: aplicar el parche de React Router en homologación

## Alcance

`homologacion` todavía fijaba `react-router-dom` y su dependencia
`react-router` en 7.18.4. La auditoría de producción del job `frontend`
fallaba por [GHSA-2rq8-3rm6-2w8f](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f)
y [GHSA-qhgm-jj2j-75wj](https://github.com/advisories/GHSA-qhgm-jj2j-75wj).

Se aplica el mismo parche que en [el PR #3008](https://github.com/secretarianaf/SISOC/pull/3008):
7.18.5 en Celiaquía, INET, VPSL y `@sisoc/ui`, con el lockfile compartido
actualizado. No se agregan dependencias ni se cambian otras versiones.

## Comportamiento

No cambia la aplicación ni la configuración de CI. Los cuatro paquetes
siguen compartiendo una sola copia de cada paquete de React Router.

## Verificación

En Docker, con `node:22.14.0` y `npm ci`, el comando de CI
`npm audit --omit=dev --audit-level=low` pasó de dos alertas altas a cero
vulnerabilidades. `npm ls react-router react-router-dom --all` confirmó la
resolución deduplicada en 7.18.5. Pasaron `npm run lint` (tres advertencias,
sin errores), `npm run typecheck`, `npm run build`, `npm run test` (105
pruebas) y `npm run test:e2e` (4 pruebas). `npm run types:generate` reprodujo
el archivo generado del repositorio y `npm run api:check` pasó.

El resultado de `deploy_guard` y los contratos generados por Django deben
confirmarse en la CI del PR; la auditoría local no certifica esos pasos.
