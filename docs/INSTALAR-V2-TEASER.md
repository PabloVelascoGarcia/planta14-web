# Instalar la página de espera en planta14.com

Para Claude Code en el PC de Pablo (Code local), con el agente SSH cargado.

Rama **`desarrollo/planta14-v2-retoques-portada`**. No se han tocado `main`, `mejora/presentacion-la-voz` ni el
servidor. Sin PR.

**Commit: `9342f2c`** (`9342f2cf5c0a62c2b7d451ce9829a4d52936c600`). El commit siguiente solo añade esta guía.

- **Sin migraciones.** Solo cambia Caddy: la web no se reconstruye ni se reinicia.
- **pruebas.planta14.com no cambia** (misma configuración de Caddy, comprobada con y sin la página de espera).
- **El DNS no se toca:** `planta14.com` y `www.planta14.com` ya apuntan a 87.106.30.18. **No se tocan MX, TXT
  (SPF, DMARC, verificaciones) ni los registros de DKIM ni ningún otro del correo.**

## Qué hace

| Pieza | Qué es |
|---|---|
| `infra/teaser/index.html` | La página de espera, tal cual, en un único fichero sin nada externo. |
| Caddy (`PLANTA14_TEASER=on`) | `planta14.com` sirve solo esa página, con certificado automático de Let's Encrypt. Cualquier otra ruta da la misma página con código 200. `www.planta14.com` → `https://planta14.com` (301, con la ruta) y `http://` → `https://`. Cabeceras: HSTS, `nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy` y una política de contenido que solo permite el estilo y el script de la propia página. Caché de 5 minutos. **Sin noindex.** Registro de accesos aparte: `teaser-access.log`. |
| `.env` | `PLANTA14_TEASER=on` la enciende, `off` (o sin la línea) la apaga. El despliegue se niega a encenderla con `SITE_DOMAIN=planta14.com`, para que el día del paso no se pise con la web. |
| `infra/deploy/visitas-teaser.sh` | Tabla de visitas por día (ver abajo). |
| `docs/PASO-A-PLANTA14.md` | Actualizada: el DNS ya está hecho y el día del paso se pone `PLANTA14_TEASER=off` junto a las líneas de producción. |

## Pasos en el servidor

**1. Estado:**

```bash
ssh planta14@87.106.30.18
```

```bash
cd /srv/planta14/app
```

```bash
bash infra/deploy/status.sh --env-file infra/.env.production
```

Debe decir `/api/health: ok`, sin mantenimiento ni restauración pendiente. Anota la versión (hoy, `9c5261a`).

**2. Traer el commit** (solo cambian archivos de Caddy y de la página; la web instalada sigue siendo la misma):

```bash
git fetch origin desarrollo/planta14-v2-retoques-portada
```

```bash
git checkout --detach 9342f2cf5c0a62c2b7d451ce9829a4d52936c600
```

**3. Encender la página de espera en el `.env`** (quita la línea si ya existía y la añade con `on`):

```bash
sed -i '/^PLANTA14_TEASER=/d' infra/.env.production && echo 'PLANTA14_TEASER=on' >> infra/.env.production
```

```bash
grep '^PLANTA14_TEASER=' infra/.env.production
```

Debe salir `PLANTA14_TEASER=on`.

**4. Aplicar Caddy** (recrea solo el contenedor de Caddy, unos segundos; la web no se reinicia):

```bash
bash infra/deploy/aplicar-caddy.sh --env-file infra/.env.production
```

```bash
echo "código: $?"
```

Debe terminar con código 0 y decir:
- `/api/health: 200 · portada sin contraseña: 401` (pruebas sigue con su contraseña, como siempre);
- `Página de espera EN planta14.com: certificado válido y página servida`;
- `www.planta14.com → 301 https://planta14.com/`.

La primera vez, Let's Encrypt tarda unos segundos; el script espera hasta 3 minutos.

## Comprobar el certificado

Desde el servidor, el registro de Caddy debe mostrar el certificado obtenido para los dos nombres:

```bash
docker logs planta14-caddy-1 2>&1 | grep -E 'certificate obtained successfully' | grep -E '"identifier":"(www\.)?planta14\.com"'
```

Y el certificado servido, con su emisor (Let's Encrypt) y su caducidad:

```bash
echo | openssl s_client -connect planta14.com:443 -servername planta14.com 2>/dev/null | openssl x509 -noout -subject -issuer -dates
```

Desde el ordenador y desde el móvil con datos: `https://planta14.com` muestra «Muy pronto» con el candado,
`http://planta14.com` y `https://www.planta14.com/lo-que-sea` llevan a `https://planta14.com`, y
`https://pruebas.planta14.com` sigue pidiendo la contraseña común.

**Si el certificado no sale** (el script termina con código 1), mira el motivo:

```bash
docker logs --tail 80 planta14-caddy-1
```

Lo habitual: el DNS aún no ha llegado (`Resolve-DnsName planta14.com` en PowerShell debe dar `87.106.30.18`), una
«Redirección» de dominio activa en IONOS o un registro CAA que no permite `letsencrypt.org`. Caddy lo reintenta
solo; cuando esté resuelto, vuelve a lanzar el paso 4.

## Ver las visitas

En el servidor:

```bash
bash infra/deploy/visitas-teaser.sh
```

Opciones: `--dias 30` (por defecto, 14). Saca dos tablas por día (hora de Madrid):

- **Visitas:** páginas abiertas por un navegador, sin contar robots.
  - **Visitantes aproximados:** direcciones IP truncadas distintas (varias personas en la misma red cuentan como
    una).
  - **Procedencia:** LinkedIn, Google, Facebook, X, otras webs (con las más frecuentes debajo) o directo. «Directo»
    es sin procedencia: enlace escrito, favoritos o apps que no la mandan, como a menudo LinkedIn y WhatsApp.
  - **Proporción de móvil y ordenador.**
- **Robots conocidos:** buscadores, vistas previas de LinkedIn, Facebook, X y WhatsApp, IA, monitores y escáneres. No
  cuentan como visitas.

No guarda nada ni muestra ninguna IP: las trunca al leerlas y solo las cuenta. Lee
`/var/log/planta14/caddy/teaser-access.log` y sus copias rotadas; si no tiene permiso para leerlas, las lee desde el
contenedor de Caddy.

## Vuelta atrás

Apagar la página de espera (planta14.com vuelve a no servir nada; pruebas sigue igual):

```bash
sed -i 's/^PLANTA14_TEASER=.*/PLANTA14_TEASER=off/' infra/.env.production
```

```bash
bash infra/deploy/aplicar-caddy.sh --env-file infra/.env.production
```

Volver además a los archivos de antes (no hace falta para apagarla):

```bash
git checkout --detach 9c5261afcaae3aa06d9407829912e3a4fcee2e0e
```

```bash
bash infra/deploy/aplicar-caddy.sh --env-file infra/.env.production
```

## Importante para los siguientes despliegues

- **Despliega siempre `9342f2c` o un commit posterior de esta rama.** Un commit anterior no tiene la página de espera
  y, al recrear Caddy, planta14.com dejaría de servirla.
- **Para instalar el magazine** (`docs/INSTALAR-V2-MAGAZINE.md`), usa este mismo commit en lugar de `588d1c1`: lo
  incluye entero, con la misma migración.
- **El día del paso** (`docs/PASO-A-PLANTA14.md`, apartado 4): `PLANTA14_TEASER=off` junto a las líneas de
  producción. Los certificados de planta14.com y www ya estarán emitidos y Caddy los reutiliza.

## Pruebas

| Prueba | Resultado |
|---|---|
| `infra/test/teaser-test.sh` (nueva, 36 comprobaciones con Caddy real) | Superada: página tal cual en cualquier ruta (200), www y http → https, cabeceras, sin noindex, hashes de la política de contenido, despliegue que se niega con `SITE_DOMAIN=planta14.com`, informe de visitas sin IPs |
| Con la página de espera encendida, pruebas.planta14.com sigue igual | Superada: misma configuración de Caddy (comparada) y mismas respuestas, contraseña y cabeceras con y sin ella |
| `pruebas-config-test.sh`, `preproduccion-test.sh` (Caddy existentes), `shellcheck` | Superadas |
| CI | En verde (`9342f2c`) |
