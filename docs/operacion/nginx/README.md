# Nginx de SISOC

`sisoc-produccion.conf` es la referencia del vhost de producción.

## La cadena TLS tiene que estar completa

`ssl_certificate` apunta a `fullchain.crt`, que debe contener **el certificado
del sitio y el intermedio**, en ese orden. Si sólo tiene el de hoja, los
navegadores y `curl` igual funcionan —completan la cadena por AIA— pero
**Android no lo hace**: las apps móviles fallan con un `Network Error` genérico
en todas las requests, sin ninguna pista de la causa.

Ya pasó dos veces: al equipo de SISOC - Mobile (comedores) le llevó días
diagnosticarlo, y volvió a aparecer con DataCalle en septiembre de 2026.

**Verificación** (tiene que dar **2**, no 1):

```bash
openssl s_client -connect sisoc.secretarianaf.gob.ar:443 \
  -servername sisoc.secretarianaf.gob.ar </dev/null 2>/dev/null \
  | grep -c "BEGIN CERTIFICATE"
```

Y la validación completa no debe dar error:

```bash
openssl s_client -connect sisoc.secretarianaf.gob.ar:443 \
  -servername sisoc.secretarianaf.gob.ar </dev/null 2>&1 \
  | grep "Verify return code"
# esperado: Verify return code: 0 (ok)
# síntoma:  Verify return code: 21 (unable to verify the first certificate)
```

**Arreglo**: concatenar el intermedio de la CA al certificado del sitio y
recargar nginx.

```bash
cat sitio.crt intermedio.crt > /etc/apache2/certs/fullchain.crt
nginx -t && systemctl reload nginx
```

El intermedio actual es **Sectigo Public Server Authentication CA DV R36**.
Conviene repetir la verificación después de cada renovación del certificado:
es el momento en el que se vuelve a perder.

## Referencias Nginx por entorno

Los archivos `sisoc-produccion.conf` y `sisoc-qa.conf` son candidatos de referencia, no prueba del estado efectivo ni autorizacion para instalarlos. Produccion conserva el contrato suministrado; QA conserva la referencia suministrada. HML tiene un candidato basado en producción; sus rutas, TLS y topología requieren comparación por Infra con hml-old antes de activarlo.

Antes de incorporar un entorno, Infra debe comparar el vhost y el snippet PWA efectivos con los candidatos y conservar toda ruta, proteccion y dependencia vigente. El archivo `sisoc-pwas.conf` del repositorio no acredita el contenido activo en ningun entorno. Las zonas `default` y `sisoc_admin` de produccion y los certificados son dependencias externas, no se crean aqui.

La regla existente para `/media/cdi/` en la referencia de produccion no debe activarse sin completar la remediacion y verificacion documentadas en [comandos de administracion](../comandos_administracion.md). No cerrar `/media/documentacion/`; sigue siendo utilizada por Comedores. La proteccion de CDF se refiere a `/media/centrodefamilia/cargas_masivas/` y no debe confundirse con otras rutas de CDF.

Los documentos de Dispositivos (`/media/dispositivos/`) se sirven solo por la ruta autorizada `/dispositivos/<pk>/documentacion/<campo>/`, que aplica permiso y alcance territorial (#3068). La aplicacion ya no enlaza `/media/dispositivos/`, de modo que el bloqueo puede activarse en cualquier orden respecto del deploy; hasta activarlo, quien conozca la URL directa puede seguir leyendo esos archivos.

Para probar sin hosts reales: `python src/backends/kernel/tests/test_nginx_docker_contract.py`. El test genera certificados temporales y usa contenedores sin red con archivos sinteticos; no acredita el estado de ningun servidor.

Los deploys no comparan, instalan ni recargan Nginx. Estas referencias no prueban la configuración activa; cualquier cambio en servidores requiere revisión y autorización separadas.

## Límite para el formulario de DDJJ PAS

Las referencias de producción, homologación y QA reservan una zona por entorno
para `/pas/ddjj/formulario/`. Esta zona admite 20 solicitudes por segundo por
IP y una ráfaga de 200 solicitudes excedentes sin demora. Nginx responde
`429` al rebasar la ráfaga. Aplica al formulario y a las rutas de datos,
municipios y envío de ambas versiones. Los demás módulos siguen usando sus
reglas de tráfico. Una respuesta `429` del proxy deja disponible el enlace.

Al comparar con el vhost efectivo, Infra debe comprobar que `$remote_addr`
identifique al cliente. Si hay un proxy delante, la IP reenviada debe provenir
de un intermediario de confianza.

## Límite de solicitudes (limit_req)

Dónde vive la regla:

- **Vhost** (`sisoc-produccion.conf`): `limit_req zone=default burst=40 nodelay;`
  dentro de `location /`.
- **Host** (`/etc/nginx/nginx.conf`, bloque `http`): la directiva
  `limit_req_zone` que define la zona `default`. **No está versionada.**

Si se supera el límite en `location /`, Nginx responde **429** con `Retry-After: 1` y cuerpo
JSON `{"detail":"Demasiadas solicitudes. Reintente en unos segundos."}`
(mismo formato `detail` que DRF), en lugar de una página HTML.
`/admin/` conserva su limitador independiente (`sisoc_admin`) y su respuesta previa.

`burst=40 nodelay` absorbe ráfagas cortas de un mismo cliente sin encolarlas;
pasado el burst se rechaza de inmediato.

Valores reales de la zona:

| Entorno | Clave | Tasa | Tamaño de zona |
|---------|-------|------|----------------|
| PRD     | pendiente de relevar por operador | pendiente | pendiente |
| HML     | pendiente de relevar por operador | pendiente | pendiente |

No hay valores verificados en el repositorio: no tomar ejemplos de otras ramas
o documentos como evidencia.

Checklist del operador:

1. Leer `limit_req_zone` en `/etc/nginx/nginx.conf` de PRD y HML y completar la
   tabla por PR.
2. Verificar si la clave es la IP del cliente y si oficinas detrás de NAT
   comparten esa IP (H5).
3. Verificar si la llamada interna core -> backend PWA (origen de
    `SISOC_BACKENDS`) pasa por el Nginx público (H4).
4. Solo con la autorización correspondiente, aplicar el vhost, ejecutar `nginx -t`
   y recargar si la validación es correcta.
5. En el entorno autorizado, verificar que al superarse el límite de `location /`
   el 429 trae `Retry-After` y
   `Content-Type: application/json`.
