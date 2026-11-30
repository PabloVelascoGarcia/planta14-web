# Instalar la mejora de rendimiento de las páginas públicas

Para Claude Code en el PC de Pablo (Code local), con el agente SSH cargado.

Rama **`desarrollo/planta14-v2-retoques-portada`**, sobre **`8686318`** (lo instalado en pruebas). No se han tocado
`main`, `mejora/presentacion-la-voz` ni el servidor. Sin PR.

**Commit a desplegar: `9c5261a`** (`9c5261afcaae3aa06d9407829912e3a4fcee2e0e`).

- **Sin migraciones.** No cambia ningún dato.
- **Cambia Caddy** (caché del navegador para logotipo, escudos y fotos de cabecera): después de desplegar hay que
  aplicar Caddy (paso 3).
- **Compose:** nueva variable interna `REVALIDATE_URL=http://app:3000` (no hay que tocar el `.env`).
- La redacción no nota nada: lo que publica, corrige o despublica se ve al momento. Lo único: una noticia
  **programada** sale como mucho un par de minutos después de su hora (está en el manual).

## Diagnóstico

Medido en local, con contenido de prueba, 10 visitas seguidas a cada página. «Sentencias» son las consultas a
PostgreSQL de cada visita, contadas en su registro.

| Página | Procesador por visita | Sentencias SQL por visita | Por qué se fabricaba en cada visita |
|---|---|---|---|
| Portada | 134 ms | 32 | `force-dynamic` en el layout común; lee 3 veces todas las noticias publicadas (relaciones a profundidad 2) y 3 veces los espacios municipales |
| Noticia | 123 ms | 27 | El mismo layout; la cabecera, el pie y «Última hora» se leían en cada página |
| Espacio municipal activo (Mieres) | 104 ms | 42 | Layout, y además leía `?seccion=` de la dirección |
| Concejo sin espacio activo (Aller) | 71 ms | 23 | Layout |
| Sección (Sociedad) | 63 ms | 15 | `force-dynamic` propio |
| Etiqueta (Minería) | 90 ms | 21 | `force-dynamic` y `?pagina=` |
| «Útil» general | 98 ms | 55 | Layout; la caché de las fuentes externas en la base de datos se leía entera en cada visita |
| «Útil» de Lena | 60 ms | 30 | Layout |
| Fiestas | 37 ms | 12 | Layout y `?concejo=` |
| Ficha de fiesta | 46 ms | 18 | Layout |
| Agenda | 57 ms | 20 | Layout |

Lo demás que se revisó:

- **`cookies()` o `headers()`:** no se usan en las páginas públicas; solo en el CMS, el panel, la vista previa y la
  administración, que deben fabricarse en cada visita.
- **`fetch` sin caché:** no hay. Las páginas leen Payload directamente.
- **Datos externos** (AEMET, 112, BDNS, BOE, DGT): ya no se consultaban al pintar. Se leía la copia de la base de
  datos, que renueva el servidor en segundo plano. Eso no cambia.
- **Imágenes al vuelo:** solo la imagen para redes (`/noticia/…/redes.jpg`), que piden las redes sociales, no los
  lectores. Las fotos salen de su almacenamiento.
- **Contraseña común de pruebas (Caddy):** medido con el mismo hash de coste 14.
  - La **primera** petición de cada lector cuesta 1,08 s de procesador (bcrypt). Las siguientes, 1 ms, porque Caddy
    recuerda las credenciales ya comprobadas.
  - No explica la lentitud y en producción no habrá contraseña.
  - Una contraseña **equivocada** cuesta 1 s cada vez: si alguien la probara a mano muchas veces, gastaría procesador.
    No se cambia, porque desaparece con el paso a planta14.com. Si hiciera falta antes, se puede generar el hash con
    un coste menor (`caddy hash-password --cost 10`).
- **Compresión:** Caddy ya comprime con zstd y gzip.
- **Caché del navegador:**
  - Los archivos de `/_next/static` ya iban con un año.
  - El logotipo, los escudos y las fotos de cabecera de los concejos (carpetas `public/…`) iban con `max-age=0` y se
    volvían a pedir en cada visita: ahora una semana.
  - Las fotos de las noticias ya salen de su almacenamiento con un día.

## Qué cambia

| Punto | Cambio |
|---|---|
| Caché de páginas | El layout público ya no obliga a fabricar cada página. Las páginas se sirven ya hechas y se renuevan en segundo plano: portada, concejo, sección, comarca, opinión y agenda cada 60 s; «Útil» cada 120 s; noticias, fichas de fiesta y autores cada 300 s (en la práctica, cada 60 s, porque sus datos se renuevan cada minuto). |
| Gestor de caché propio | `lib/page-cache-handler.mjs`, en la memoria de la web y acotado a 96 MiB (`PAGE_CACHE_MB`). Nunca sirve lo pregenerado al compilar: la imagen se compila sin base de datos, en modo demostración. Cada despliegue arranca con la caché vacía. |
| Publicar, al momento | Crear, cambiar, publicar, despublicar o borrar cualquier contenido público vacía la caché entera; la siguiente visita a cada página ya lo ve. Vale para todas las colecciones (noticias, imágenes, fiestas, cartas, autores, secciones, etiquetas, concejos, espacios y contenido municipal, «Útil») y para los ajustes públicos (última hora, lemas, pie, principios, fiestas, cartas). Los borradores que nunca estuvieron publicados no la vacían. Si el cambio llega desde fuera de la web (importadores en el contenedor de migraciones, scripts), avisa a la web por una dirección interna protegida (`/api/revalidar`, con una contraseña derivada del secreto de Payload). |
| Lo personal, fuera de la caché | CMS, panel, vista previa, administración y las páginas que leen la dirección (confirmar carta o fiesta, boletín, buscador, filtros de fiestas, etiquetas paginadas, listados de «Útil») se fabrican en cada visita y nunca entran en la caché. `/concejo/…` también: solo redirige al espacio del concejo, y una redirección guardada salía con la cabecera repetida. |
| Consultas | Noticias, autores, espacios, contenido municipal, navegación, fiestas, textos y última hora se leen una sola vez por visita y se reutilizan entre visitas hasta que se publica algo (`lib/data-cache.ts`). Así, también las páginas que se siguen fabricando en cada visita (fiestas con filtro, etiquetas) dejan de repetir lecturas. No se han añadido índices: con este volumen no hacen falta y las consultas pesadas ya no se repiten. |
| Concejo y `?seccion=` | Los enlaces a una sección del espacio municipal (Avisos, Agenda…) siguen funcionando. La página sale ya hecha con Noticias y el navegador cambia a la sección pedida al cargar. |
| Pre-carga de enlaces | Con las páginas estáticas, Next pre-cargaba por completo cada página enlazada que entraba en pantalla: unas 60 peticiones por visita (de 67 peticiones a 18 en la portada). Ahora solo se pre-carga al mostrar intención: pasar el ratón, tocar o llegar con el teclado (`components/link.tsx`). |
| Caddy | Una semana de caché del navegador para logotipo, escudos y fotos de cabecera. |

## Resultados: antes y después

Mismo script (`scripts/prueba-carga.mjs`, 50 lectores durante 5 minutos), en local, con la misma base de datos de
prueba. La web y PostgreSQL se limitaron a los mismos 2 núcleos, como en el servidor; los lectores simulados, en otros
dos. Sin Caddy ni contraseña.

| Tipo de página | Antes: mediana / p95 | Después: mediana / p95 |
|---|---|---|
| Portada | 2,28 s / 3,50 s | 7 ms / 15 ms |
| Noticia | 1,58 s / 2,63 s | 6 ms / 16 ms |
| Concejo | 1,68 s / 2,79 s | 6 ms / 14 ms |
| «Útil» | 0,90 s / 1,51 s | 6 ms / 16 ms |
| Fiestas | 0,90 s / 1,61 s | 7 ms / 24 ms |

| Medida | Antes | Después |
|---|---|---|
| Peticiones en 5 minutos (sin errores) | 4.166 | 7.467 (el límite son las pausas de lectura de los 50 lectores, no el servidor) |
| Procesador medio de la web | 1,03 núcleos (un núcleo saturado: la web es un solo proceso de Node) | 0,15 núcleos |
| Memoria máxima de la web | 697 MiB | 358 MiB |
| Umbrales de la guía (p95 < 1,5 s; portada < 1 s) | no se cumplen | se cumplen con mucho margen |

En pruebas.planta14.com el procesador es más lento que en local (antes daba un p95 de 10,9 s en la portada). La
comprobación definitiva es repetir allí la prueba de carga (paso 5 de las comprobaciones).

## Pasos en pruebas.planta14.com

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

Debe decir `/api/health: ok` y la versión `8686318`.

**2. Fijar el commit y desplegar:**

```bash
git fetch origin desarrollo/planta14-v2-retoques-portada
```

```bash
git checkout --detach 9c5261afcaae3aa06d9407829912e3a4fcee2e0e
```

```bash
bash infra/deploy/deploy.sh --env-file infra/.env.production 9c5261afcaae3aa06d9407829912e3a4fcee2e0e
```

```bash
echo "código: $?"
```

Debe terminar en «Desplegada», con código 0, sin migraciones nuevas.

**3. Aplicar Caddy** (caché del navegador para logotipo, escudos y fotos de cabecera):

```bash
bash infra/deploy/aplicar-caddy.sh --env-file infra/.env.production
```

Debe terminar sin errores (recrea solo el contenedor de Caddy, unos segundos).

**4. Estado otra vez:**

```bash
bash infra/deploy/status.sh --env-file infra/.env.production
```

Debe decir `/api/health: ok` y la versión `9c5261a`.

**5. Si algo falla:** si `deploy.sh` terminó con código 1 o 2, sigue lo que dice. Si fue bien pero algo no funciona,
vuelve a `8686318` (no hay nada que deshacer en la base de datos) y aplica Caddy otra vez:

```bash
git checkout --detach 868631812d2dc005139618747e65eb6fcab9e580
```

```bash
bash infra/deploy/deploy.sh --env-file infra/.env.production 868631812d2dc005139618747e65eb6fcab9e580
```

```bash
bash infra/deploy/aplicar-caddy.sh --env-file infra/.env.production
```

## Comprobaciones después del despliegue

1. **La portada sale de la caché.** Desde el PC (PowerShell), con la contraseña común, dos veces seguidas. La
   segunda debe decir `x-nextjs-cache: HIT`:

   ```powershell
   curl.exe -sI -u planta14 https://pruebas.planta14.com/ | Select-String "x-nextjs-cache"
   ```

2. **Publicar se ve al momento.** Con una cuenta de la redacción, publica una noticia de prueba en Mieres con una
   etiqueta. Al instante, recargando, sale en la portada, en `/mieres`, en su sección y en su etiqueta. Corrígele el
   título: se ve el nuevo. Despublícala: desaparece de todas. Bórrala.
3. **El panel y el CMS siguen siendo personales.** Entra en el panel de un concejo: ves tus publicaciones. En otra
   ventana privada, sin sesión, `/lena/panel` pide entrar. En `/lena` no aparece nada de tu sesión.
4. **Enlaces a secciones del concejo:** `https://pruebas.planta14.com/lena?seccion=event` abre la Agenda de Lena.
5. **Prueba de carga** (`docs/PASO-A-PLANTA14.md`, apartado 7), con la contraseña común y la memoria por SSH:

   ```powershell
   node scripts/prueba-carga.mjs --ssh planta14@87.106.30.18
   ```

   Debe terminar con todos los umbrales en `OK`: p95 de todas las páginas por debajo de 1,5 s y de la portada por
   debajo de 1 s, sin errores ni reinicios, y la memoria de la web por debajo del 85 % de su límite.

## Pruebas

- **Participación completa** (`npm run test:participacion`): 80 PASS, incluidos los 3 del nuevo bloque «Rendimiento»
  (caché, publicar al momento y sin fugas de sesión).
- **CI:** en verde en `31dc16d` y `9c5261a`, con la nueva comprobación «Caché de páginas públicas (la portada no se
  fabrica en cada visita)», que falla si la portada vuelve a fabricarse en cada visita.
- **Batería reducida**, toda superada:
  - ensayo de despliegue de producción (`production-deploy-test.sh`); los dos «FALLO: /api/health» del registro son
    los fallos provocados a propósito para probar la vuelta atrás;
  - unitarias, tipos, lint (0 errores) y compilación, más la comprobación de la caché de páginas;
  - instalación, shellcheck, modo preproducción y configuración de pruebas.planta14.com;
  - imagen y e2e de staging;
  - ningún volumen de Docker nuevo.
- **Memoria al compilar:** pico de 1,78 GB, frente a 1,85 GB en el encargo anterior.

## Dudas resueltas por prudencia

1. **Vaciar toda la caché al publicar** (y no solo las páginas afectadas): es más sencillo y no se equivoca. Con
   pocas publicaciones al día, rehacer las páginas en la siguiente visita apenas cuesta.
2. **Fuentes externas:** su renovación (la DGT, cada 5 minutos) no vacía la caché. Las páginas de «Útil» se renuevan
   solas cada 2 minutos.
3. **Lo que cambia por la hora** (noticias programadas, «Última hora» que caduca, avisos «Mostrar hasta»): se ve al
   renovarse la página, como mucho uno o dos minutos después (cinco en páginas como los textos legales).
4. **Pre-carga de enlaces:** se carga al mostrar intención y no al entrar en pantalla. La navegación sigue siendo
   rápida y el servidor no recibe decenas de peticiones por visita.
5. **Una sola caché por proceso:** el servidor tiene una sola web. Si algún día hubiera varias, haría falta una caché
   compartida.
6. **Fiestas con filtro y etiquetas paginadas** siguen fabricándose en cada visita, porque dependen de la dirección.
   Ya no repiten lecturas, y en la prueba de carga las fiestas dan un p95 de 24 ms.
