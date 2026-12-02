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

## Limite de solicitudes (limit_req)

Donde vive la regla:

- **Vhost** (`sisoc-produccion.conf`): `limit_req zone=default burst=40 nodelay;`
  dentro de `location /`.
- **Host** (`/etc/nginx/nginx.conf`, bloque `http`): la directiva
  `limit_req_zone` que define la zona `default`. **No esta versionada.**

Si se supera el limite, nginx responde **429** con `Retry-After: 1` y cuerpo
JSON `{"detail":"Demasiadas solicitudes. Reintente en unos segundos."}`
(mismo formato `detail` que DRF), en lugar de una pagina HTML.

`burst=40 nodelay` absorbe rafagas cortas de un mismo cliente sin encolarlas;
pasado el burst se rechaza de inmediato.

Valores reales de la zona:

| Entorno | Clave | Tasa | Tamano de zona |
|---------|-------|------|----------------|
| PRD     | pendiente de relevar por operador | pendiente | pendiente |
| HML     | pendiente de relevar por operador | pendiente | pendiente |

No hay valores verificados en el repositorio: no tomar ejemplos de otras ramas
o documentos como evidencia.

Checklist del operador:

1. Leer `limit_req_zone` en `/etc/nginx/nginx.conf` de PRD y HML y completar la
   tabla por PR.
2. Verificar si la clave es la IP del cliente y si oficinas detras de NAT
   comparten esa IP (H5).
3. Verificar si la llamada interna core -> backend PWA (origen de
   `SISOC_BACKENDS`) pasa por el nginx publico (H4).
4. Aplicar las directivas nuevas del vhost, `nginx -t` y recargar.
5. Verificar con una rafaga que el 429 trae `Retry-After` y
   `Content-Type: application/json`.
