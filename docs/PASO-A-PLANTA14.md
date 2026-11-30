# Paso de pruebas.planta14.com a planta14.com

Para Claude Code en el PC de Pablo (Code local), con el agente SSH cargado. **Se prepara, no se ejecuta todavía:** el
DNS de planta14.com no se toca hasta que Pablo lo apruebe.

## 0. Qué es y qué no es

- **El mismo servidor** (87.106.30.18), **la misma base de datos** y **las mismas imágenes** que hoy sirven
  pruebas.planta14.com. No se copia ni se migra nada: se cambia el nombre con el que se sirve la web.
- La versión de la web tiene que ser una que ya incluya la configuración por dominio y el ensayo
  (`desarrollo/planta14-v2-retoques-portada`, desde el commit de `docs/INSTALAR-V2-CARTELES.md`).
- **La configuración por dominio ya existe en el `.env`**: las mismas líneas deciden si la web es pruebas o producción.
  Mientras no se cambien, pruebas.planta14.com sigue exactamente igual que ahora.

| Línea del `.env` | Pruebas (hoy) | Producción |
|---|---|---|
| `SITE_DOMAIN` | `pruebas.planta14.com` | `planta14.com` |
| `PREPRODUCTION_AUTH` (contraseña común) | `on` | `off` |
| `SITE_INDEXABLE` (buscadores) | `false` | `true` |
| `CADDY_WWW_REDIRECT` (www → planta14.com) | `off` | `on` |
| `CADDY_PREVIOUS_DOMAIN_REDIRECT` | `off` | `on` |
| `SITE_PREVIOUS_DOMAIN` | (vacío) | `pruebas.planta14.com` |
| `OFFSITE_PREFIX` (copias externas) | `planta14/pruebas` | `planta14/produccion` |

**Qué cambia con la de producción.**
- **Contraseña y buscadores.** Desaparecen la contraseña común y el «noindex». `robots.txt` permite indexar y enlaza
  `sitemap.xml` y `sitemap-noticias.xml`. El CMS, la API, los paneles, el buscador interno y la vista previa siguen
  sin indexarse.
- **Direcciones.** Todas las direcciones absolutas salen de `https://planta14.com`: canónicas, boletín, correos de aviso
  y de contraseña, imagen para redes, enlaces del resumen diario y del panel, sitemaps y datos para buscadores. Lo
  hace Compose desde `SITE_DOMAIN` (`SITE_URL` y `CMS_SERVER_URL`); el código no lleva ningún dominio escrito, y lo
  comprueba `tests/dominio.test.mjs`.
- **Otros nombres.** `www.planta14.com` redirige de forma permanente (301) a `planta14.com`, conservando la ruta.
- **pruebas.planta14.com** redirige de forma permanente a la misma página de planta14.com. Es lo que propone Pablo y
  lo que se recomienda: no se pierden los enlaces ya compartidos y Google entiende que la dirección buena es la nueva.
  El registro DNS `pruebas` se queda como está para que esa redirección siga funcionando.
- **Imágenes.** Se sirven desde su propia dirección del almacenamiento (`PUBLIC_MEDIA_BASE_URL`), que no depende del
  dominio: no cambian.
- **Correo.** No cambia nada: MX, SPF, DKIM y DMARC son registros aparte que **no se tocan**. Los correos siguen
  saliendo de avisos@planta14.com por el SMTP de IONOS.
- **Sesiones.** La redacción tendrá que volver a entrar en `https://planta14.com/cms`, porque la sesión va con el
  dominio. Los ayuntamientos, en su panel.

## 1. Comprobaciones previas (unos días antes)

1. **Versión:** `bash infra/deploy/status.sh --env-file infra/.env.production` dice `/api/health: ok`, sin
   mantenimiento ni restauración pendiente, y la versión que se va a usar el día del paso (`COMMIT-VALIDADO`).
2. **Copias:** la última copia nocturna salió bien y el simulacro de restauración está hecho
   (`docs/MANUAL-OPERACION.md`).
3. **Prueba de carga** (apartado 7) superada.
4. **Ensayo general** (apartado 3) superado.
5. **Captura de todos los registros DNS** de planta14.com en el panel de IONOS (Dominios y SSL → planta14.com → DNS).
   Guárdala: es la vuelta atrás del DNS.
6. **¿Hay una redirección de dominio en IONOS?** Si planta14.com tiene configurada una «Redirección» (Dominios →
   planta14.com → Uso del dominio / Redirección), hay que quitarla el día del paso: si no, IONOS sigue respondiendo él
   y el registro A no sirve. Anótalo.
7. **¿Hay un registro CAA?** Si existe para planta14.com, debe permitir `letsencrypt.org`; si no, el certificado no
   se emitirá. Si no hay ninguno, no hace falta añadirlo.
8. Avisa a la redacción de la hora: unos minutos sin poder guardar (modo mantenimiento) y volver a entrar después.

## 2. Bajar el TTL del DNS (24 horas antes)

En el panel de IONOS, planta14.com → DNS, edita **solo estos registros** y pon el **TTL más bajo que ofrezca** (5
minutos, si aparece; si no, 1 hora). No cambies todavía su valor:

| Registro | Tipo | Hoy | El día del paso |
|---|---|---|---|
| `@` (planta14.com) | A | (el valor actual, anótalo) | **`87.106.30.18`** |
| `@` (planta14.com) | AAAA | (si existe, anótalo) | **se quita** (el servidor se publica solo por IPv4) |
| `www` | A, AAAA o CNAME | (el valor actual, anótalo) | **CNAME `planta14.com`** (o A `87.106.30.18`); quita su AAAA si lo hay |
| `pruebas` | A | `87.106.30.18` | **sin cambios** |
| MX, TXT (SPF, DMARC), CNAME o TXT de DKIM (`…._domainkey`) | — | — | **no se tocan** |

Al día siguiente, comprueba desde PowerShell que el TTL ya es el bajo (aparece en la respuesta):

```powershell
Resolve-DnsName planta14.com -Type A
```

## 3. Ensayo general sin tocar el DNS

Comprueba el Caddy de producción delante de la web real sin cambiar nada de lo que está en marcha: arranca un segundo
Caddy temporal, con la configuración de producción y un certificado interno, que escucha **solo** en el propio servidor
(127.0.0.1). La web, la base de datos y el Caddy de pruebas no se tocan.

**En el servidor:**

```bash
ssh planta14@87.106.30.18
```

```bash
cd /srv/planta14/app
```

```bash
bash infra/deploy/ensayo-dominio.sh --env-file infra/.env.production --minutos 30
```

Debe decir `OK` en cinco comprobaciones: `/api/health` 200, portada sin contraseña (200), `www` → 301 a planta14.com,
`pruebas.planta14.com` → 301 a planta14.com y cabecera HSTS. Después queda abierto 30 minutos para verlo en el
navegador.

**Desde el PC de Pablo, en otra ventana de PowerShell** (túnel SSH al Caddy temporal):

```powershell
ssh -N -L 8443:127.0.0.1:8443 planta14@87.106.30.18
```

Y, **como administrador**, añade al archivo `C:\Windows\System32\drivers\etc\hosts` esta línea (solo afecta a este
PC):

```
127.0.0.1 planta14.com www.planta14.com
```

Abre `https://planta14.com:8443/`. El navegador avisará del certificado: es el interno del ensayo, acéptalo solo aquí.

- **Debe verse:** la portada sin contraseña; `https://www.planta14.com:8443/fiestas` lleva a `https://planta14.com/fiestas`
  (sin el puerto: es la redirección de producción).
- **Es normal en el ensayo:** que los enlaces de la propia web y `robots.txt` sigan siendo de pruebas.planta14.com. La
  web cambia de direcciones al activar el `.env` de producción (apartado 5), y eso lo comprueban las pruebas
  automáticas (`tests/dominio.test.mjs` y `infra/test/production-deploy-test.sh`).

**Al terminar:** quita la línea del archivo `hosts`, cierra el túnel (Ctrl+C) y, si no esperaste los 30 minutos:

```bash
bash infra/deploy/ensayo-dominio.sh --parar
```

## 4. El día del paso, en este orden

**1. Copia de seguridad a mano:**

```bash
cd /srv/planta14/app
```

```bash
bash infra/backup/backup-postgres.sh --env-file infra/.env.production
```

```bash
bash infra/backup/backup-storage.sh --env-file infra/.env.production
```

```bash
bash infra/backup/offsite-sync.sh --env-file infra/.env.production
```

**2. Guarda una copia del `.env` de pruebas** (es la vuelta atrás):

```bash
cp -p infra/.env.production infra/.env.pruebas-antes-del-paso
```

**3. DNS** (Pablo, en el panel de IONOS), como en la tabla del apartado 2:

1. Quita la redirección de dominio de IONOS, si la había (apartado 1, punto 6).
2. Pon el A de `@` en `87.106.30.18` y quita su AAAA, si existe.
3. Pon `www` como CNAME a `planta14.com` y quita su AAAA, si existe.
4. Deja `pruebas`, MX y TXT como están.

Espera a que desde PowerShell las dos respuestas den `87.106.30.18`:

```powershell
Resolve-DnsName planta14.com -Type A
```

```powershell
Resolve-DnsName www.planta14.com
```

**4. Activa la configuración de producción** en el `.env` (`nano infra/.env.production`), con las siete líneas de la
tabla del apartado 0:

```
SITE_DOMAIN=planta14.com
PREPRODUCTION_AUTH=off
SITE_INDEXABLE=true
CADDY_WWW_REDIRECT=on
CADDY_PREVIOUS_DOMAIN_REDIRECT=on
SITE_PREVIOUS_DOMAIN=pruebas.planta14.com
OFFSITE_PREFIX=planta14/produccion
```

**5. Aplica los cambios: Caddy y certificados.** Se vuelve a desplegar la **misma** versión: no se reconstruye nada.
Activa unos minutos el modo mantenimiento, hace otra copia, reinicia la web con las direcciones nuevas y recrea Caddy,
que pide a Let's Encrypt los certificados de `planta14.com` y `www.planta14.com` (y mantiene el de
`pruebas.planta14.com` para la redirección):

```bash
DEPLOY_FORCE=1 bash infra/deploy/deploy.sh --env-file infra/.env.production COMMIT-VALIDADO
```

```bash
echo "código: $?"
```

Debe terminar en «Desplegada», con código 0. El despliegue se niega si algo no cuadra: indexar con la contraseña
puesta, indexar un dominio que no sea planta14.com o redirigir el dominio anterior sin decir cuál.

Si el certificado tarda, mira el registro de Caddy (un par de minutos es normal):

```bash
docker logs --tail 50 planta14-caddy-1
```

## 5. Comprobaciones después del cambio

Desde el móvil con datos (fuera de la red de casa) y desde el ordenador:

1. `https://planta14.com/` se ve **sin contraseña**, con candado válido y con las imágenes.
2. `https://www.planta14.com/fiestas` lleva a `https://planta14.com/fiestas`.
3. Una noticia con la dirección antigua (`https://pruebas.planta14.com/noticia/…`) lleva a la misma noticia en
   planta14.com.
4. `https://planta14.com/api/health` dice `"status":"ok"`.
5. `https://planta14.com/robots.txt` dice `Allow: /` y enlaza `https://planta14.com/sitemap.xml` y
   `https://planta14.com/sitemap-noticias.xml`. Abre los dos: las direcciones son de planta14.com.
6. En una noticia, «Ver código fuente»: no hay `noindex`, la canónica es `https://planta14.com/noticia/…` y la
   `og:image` es de planta14.com.
7. Comparte una noticia por WhatsApp: sale su imagen para redes.
8. Entra en `https://planta14.com/cms` con tu cuenta; crea un borrador y bórralo.
9. Un panel municipal: `https://planta14.com/lena/panel` pide entrar y deja entrar.
10. El correo sigue funcionando: envía y recibe un correo de prueba en info@planta14.com; en el CMS, «¿Has olvidado tu
    contraseña?» con una cuenta de prueba manda un enlace de `https://planta14.com`.
11. Estado del servidor:

```bash
bash infra/deploy/status.sh --env-file infra/.env.production
```

## 6. Vuelta atrás

**Si falla el paso 5 o alguna comprobación importante**, vuelve a la configuración de pruebas y repite el despliegue
de la misma versión. La web vuelve a ser pruebas.planta14.com con todo el contenido (nada se ha borrado):

```bash
cp -p infra/.env.pruebas-antes-del-paso infra/.env.production
```

```bash
DEPLOY_FORCE=1 bash infra/deploy/deploy.sh --env-file infra/.env.production COMMIT-VALIDADO
```

**DNS:** si el problema es del DNS o de IONOS, vuelve a poner en el panel los valores de la captura del apartado 1
(A y AAAA de `@` y `www`, y la redirección si la había). Con el TTL bajo, el cambio se nota en minutos. El correo no se
ha tocado en ningún caso.

## 7. Prueba de carga (antes del paso)

`scripts/prueba-carga.mjs`, desde el PC de Pablo contra pruebas.planta14.com.
- **Qué simula:** unos 50 lectores a la vez durante 5 minutos, con pausas de lectura, mezclando portada, noticias,
  páginas de concejo, «Útil» y fiestas.
- **Qué no toca:** solo pide páginas públicas; nunca el CMS, el panel, el inicio de sesión ni nada que escriba.
- **Qué saca:** tiempos de respuesta, errores y, por una sola conexión SSH, la memoria y la CPU de cada contenedor
  del servidor cada 15 segundos.

**Cómo se lanza** (PowerShell, en la carpeta del repositorio, con Node 20 o superior). La contraseña común va en una
variable, nunca en la orden:

```powershell
$c = Read-Host -AsSecureString "Contraseña común"; $env:PRUEBAS_CLAVE = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($c))
```

```powershell
node scripts/prueba-carga.mjs --ssh planta14@87.106.30.18
```

```powershell
Remove-Item Env:PRUEBAS_CLAVE
```

Opciones: `--usuarios 50`, `--minutos 5`, `--pausa 2000` (milisegundos de lectura entre páginas) y `--base`. Deja el
informe en `prueba-carga-AAAAMMDD-HHMM.json`; este archivo no se sube al repositorio. Antes de empezar comprueba la
contraseña y cada página: si la contraseña es mala, se para sin cargar nada. Las páginas que no responden 200 (por
ejemplo, «Útil» de un concejo sin espacio activo) las deja fuera y lo avisa.

**fail2ban y ufw no bloquean la IP de Pablo:**
- **fail2ban** solo vigila los **inicios de sesión fallidos** en el CMS (y el SSH). La prueba no inicia sesión.
- **ufw** solo limita las **conexiones nuevas al puerto 22**. La prueba usa **una** conexión SSH que dura toda la
  prueba.
- **Caddy** no limita peticiones.

Si aun así la IP quedara bloqueada (por ejemplo, por intentos de SSH con la clave equivocada), se desbloquea así:

```bash
sudo fail2ban-client unban TU-IP
```

**Umbrales aceptables** (el script los comprueba y termina con código 0 si se cumplen todos):

| Medida | Aceptable |
|---|---|
| Errores (respuestas que no son 200) | menos del 1 % |
| Errores 5xx, tiempos agotados (30 s) o sin conexión | ninguno |
| p95 de todas las páginas | menos de 1,5 s |
| p95 de la portada | menos de 1 s |
| Memoria de la web (`app`) | menos del 85 % de su límite (1 GiB por defecto) |
| Contenedores reiniciados durante la prueba | ninguno |

Si algo no se cumple, no se hace el paso: se mira primero con el informe y `docker stats`.

## 8. Buscadores, estadísticas y cookies

- **Sitemaps:** `sitemap.xml` con noticias, secciones, concejos y comarca, etiquetas con al menos 2 noticias, fiestas
  publicadas, «Útil», autores, espacios municipales, /multimedia (con al menos 6 galerías) y páginas fijas (portada,
  opinión, agenda, fiestas, cartas, publicidad, contacto, principios, normas de las cartas y textos legales). Hay
  también `sitemap-noticias.xml` para Google News, con las noticias de las **últimas 48 horas**. Los dos solo tienen
  contenido en producción (`SITE_INDEXABLE=true`), y `robots.txt` solo los enlaza ahí.
- **Datos estructurados.** Cada noticia lleva `NewsArticle`: titular, imagen grande de 1200 px para Discover, fecha de
  publicación y de última modificación, sección, autor con su página y medio (`NewsMediaOrganization` con logotipo).
  La portada lleva `NewsMediaOrganization` y `WebSite`, con los principios editoriales y el contacto. Las fiestas
  llevan `Event`.
- **Estadísticas de visitas:** sí las hay, **propias**: el CMS → Estadísticas. **No usan cookies ni identificadores ni
  ninguna herramienta externa.** Por eso **no hace falta aviso ni banner de cookies**. La web solo usa cookies técnicas
  (sesión del CMS y del panel, y el tema del CMS), que están exentas y se explican en `/cookies`. No se ha añadido
  ninguna herramienta externa (ni Google Analytics ni otras). Si algún día se añadiera, habría que poner el banner de
  consentimiento antes.

## 9. Lo que Pablo tiene que hacer fuera del servidor

1. **IONOS:** el TTL 24 horas antes, quitar la redirección de dominio si la hay y el cambio de los registros el día
   del paso (apartados 2 y 4). Nada en MX ni TXT.
2. **Google Search Console** (search.google.com/search-console).
   - Añade la propiedad **de dominio** `planta14.com`. Se verifica con un registro TXT que Search Console te da: es un
     TXT nuevo y **no** sustituye a SPF ni a DMARC.
   - Envía `https://planta14.com/sitemap.xml` y `https://planta14.com/sitemap-noticias.xml`.
   - Si se dio de alta pruebas.planta14.com, usa «Cambio de dirección» hacia planta14.com.
3. **Google News:** en el Publisher Center (publishercenter.google.com), añade la publicación «Planta 14» con
   `https://planta14.com`, la sección de contacto y los principios editoriales (`/principios`). Revisa que la página
   de autor y la de contacto estén completas. La aceptación la decide Google y puede tardar semanas.
4. **Monitor externo gratuito** sobre `https://planta14.com/api/health`, por ejemplo UptimeRobot o Better Stack, cada
   5 minutos, con aviso por correo a info@planta14.com. Si ya existe uno sobre pruebas.planta14.com, cámbiale la
   dirección.
5. **Avisar a la redacción** de la hora y de que tendrá que volver a entrar en `https://planta14.com/cms`.
