# Instalar principios editoriales, «Vídeo o audio» y magazine

Para Claude Code en el PC de Pablo (Code local), con el agente SSH cargado.

Rama **`desarrollo/planta14-v2-retoques-portada`**, sobre **`9c5261a`** (lo instalado en pruebas). No se han tocado
`main`, `mejora/presentacion-la-voz` ni el servidor. Sin PR.

**Commit a desplegar: `588d1c1`** (`588d1c139b04870765af7fce0f1e8735f6263dec`).
Este commit incluye el código; el siguiente solo añade esta guía.

**Si ya está puesta la página de espera de planta14.com** (`docs/INSTALAR-V2-TEASER.md`), despliega en su lugar
`9342f2cf5c0a62c2b7d451ce9829a4d52936c600`: incluye todo esto, con la misma migración, y no quita la página de espera.

- **Una migración, solo de esquema, que no modifica ningún dato:** `20261204_132837_magazine`.
  - Crea las tablas nuevas del magazine (piezas, sus versiones y su ajuste).
  - Añade una columna vacía en la tabla de documentos bloqueados del CMS.
  - Cambia el valor por defecto de dos columnas de los principios (solo para filas nuevas; la que hay no cambia).
- **Sin cambios en `infra/`** ni en Caddy ni en el `.env`.
- **El magazine queda oculto** hasta que la administración marque «Magazine activo».

## Qué cambia

| Punto | Cambio |
|---|---|
| 1. Principios editoriales | `/principios` con el texto nuevo («Cerca de la gente», «Mirada positiva, sin esconder nada», «Criterio propio», «Todas las voces», «Rigor y rectificación» y «Respeto»), sin «Texto provisional pendiente de revisión». En pruebas el texto vive en el CMS (Globales → Principios editoriales). Como no se puede tocar contenido, no se reescribe la base de datos. Si lo guardado sigue siendo exactamente el texto provisional inicial, la web y el CMS ya muestran el nuevo, y al guardar desde el CMS queda guardado. Si alguien lo había cambiado a mano, se respeta y hay que pegar el texto nuevo (comprobación 1). Revisados el pie (solo enlaza), el aviso legal y la página de contacto (no lo contradicen) y el manual de operación (actualizado). |
| 2. Vídeo o audio | Antes el texto de una noticia no admitía vídeo ni audio, solo enlaces. Ahora hay un bloque **«Vídeo o audio»** (junto a «Imagen» y «Galería»), con enlace, título y pie, para YouTube, Vimeo, iVoox (episodio) y Spotify (episodio, programa, canción, álbum o lista). El CMS rechaza cualquier otro enlace. En la web sale un recuadro propio con «Reproducir vídeo» o «Escuchar». Hasta que el lector pulsa, no se carga nada de la plataforma: ni reproductor, ni miniatura, ni cookies. YouTube se carga en su modo sin cookies (`youtube-nocookie.com`) y Vimeo con «no rastrear». Los vídeos van a 16:9 y los audios con altura fija, adaptados al móvil. Vale para una entrevista larga en podcast. También está en el magazine. |
| 3. Magazine | Una **colección propia** en el CMS («Magazine»), con tipo de pieza (reportaje, entrevista o columna), título, entradilla, foto principal y pie, texto con el mismo editor (Imagen, Galería, Vídeo o audio), autor (las mismas firmas, con la firma fija) y fecha. Es lo más simple y seguro. Como tipo de noticia habría que excluirlo a mano de cada lista del periódico (portada, concejos, secciones, etiquetas, autor, boletín, RSS, buscador, sitemap, Multimedia) y cargar con concejo y sección obligatorios que no tienen sentido aquí. Como colección aparte, solo sale donde se pide. Las imágenes siguen las mismas normas: comprobación de derechos al publicar, copia pública y rótulo «Ilustración generada con IA». |
| Dirección y ajustes | `/magazine` (portada con las últimas piezas) y `/magazine/<pieza>`. Globales → **Magazine**, solo para la administración: **Magazine activo** (desmarcado por defecto), **Nombre** (por defecto «Magazine») y **Lema**. |
| Oculto por defecto | Mientras esté desactivado: sus direcciones dan 404 y no sale en el menú, la portada, el buscador ni el sitemap. La API del CMS no lo da a nadie sin sesión de la redacción (tampoco con el magazine activo: la web lo lee por dentro). Sus fotos no tienen copia pública si nada más las usa, y al activarlo o desactivarlo se crean o se quitan. La redacción y la administración lo ven en **vista previa**: cada pieza, con el botón «Vista previa» del CMS (`/vista-previa/magazine/<id>`), y la portada con borradores en `/vista-previa/magazine`. |
| Activado | Enlace en el menú con su nombre, bloque oscuro en la portada con las tres últimas piezas, resultados «En <nombre>» en el buscador y sus direcciones en el sitemap. |
| Aspecto | Fondo carbón, sin la cabecera ni el pie del periódico, con cabecera propia (nombre sobre fondo claro y enlace a la portada de Planta 14). Titulares de 44 a 112 px, foto a todo el ancho, columna de lectura de 700 px como máximo, letra de 21 px, capitular, citas grandes y pie propio. Referencia visual: el semanal de la demo (`/niebla`), sin ninguna de sus fotos. |
| Caché | `/magazine` y sus piezas entran en la caché de páginas (renovadas cada 60 y 300 s) y se vacían al publicar, corregir, despublicar o borrar una pieza y al cambiar los ajustes del magazine, como el resto. |
| Manual | `MANUAL-REDACCION.md`: el apartado 6 incluye «Vídeo o audio», el apartado 10 nuevo es «El magazine» y la activación queda en el apartado de la administración. Capturas regeneradas con el CMS y la web reales (`08`, `22`, `23`, `24` y `25` son nuevas; `05` ya muestra «Vídeo o audio» en el menú). El manual de los ayuntamientos no cambia. |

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

Debe decir `/api/health: ok`, sin mantenimiento ni restauración pendiente, y la versión `9c5261a`.

**2. Fijar el commit y desplegar:**

```bash
git fetch origin desarrollo/planta14-v2-retoques-portada
```

```bash
git checkout --detach 588d1c139b04870765af7fce0f1e8735f6263dec
```

```bash
bash infra/deploy/deploy.sh --env-file infra/.env.production 588d1c139b04870765af7fce0f1e8735f6263dec
```

```bash
echo "código: $?"
```

Debe terminar en «Desplegada», con código 0, y decir «Migraciones aplicadas: 20261204_132837_magazine».

**3. Estado otra vez:**

```bash
bash infra/deploy/status.sh --env-file infra/.env.production
```

Debe decir `/api/health: ok` y la versión `588d1c1`.

**4. Si algo falla:** si `deploy.sh` terminó con código 1 o 2, sigue lo que dice. Si fue bien pero algo no funciona,
vuelve a `9c5261a` **sin deshacer la migración**: la versión anterior no usa las tablas nuevas ni la columna vacía (las
piezas que se hubieran escrito siguen guardadas para cuando se vuelva a instalar).

```bash
git checkout --detach 9c5261afcaae3aa06d9407829912e3a4fcee2e0e
```

```bash
bash infra/deploy/deploy.sh --env-file infra/.env.production 9c5261afcaae3aa06d9407829912e3a4fcee2e0e
```

## Comprobaciones después del despliegue

1. **Principios:** abre `https://pruebas.planta14.com/principios`. Debe salir «Planta 14 nace para contar las Cuencas
   desde dentro…» y los seis principios nuevos, sin el aviso de texto provisional. Si sigue saliendo el texto antiguo,
   es que alguien lo había cambiado en el CMS. Entra con la cuenta de administración en **Globales → Principios
   editoriales** y pega el texto nuevo: la entradilla y seis principios, con título y texto cada uno. Desmarca el aviso
   y guarda.
2. **Vídeo o audio:** en una noticia de prueba (borrador), escribe «/» en el texto y elige **Vídeo o audio**. Pega un
   enlace de YouTube y otro de un episodio de iVoox o Spotify, ponles título y pulsa **Vista previa**. Se ven dos
   recuadros con «Reproducir vídeo» y «Escuchar». Al pulsar, se carga el reproductor. Con un enlace de otra web, el CMS
   no deja guardar. Borra la noticia de prueba.
3. **Magazine oculto:** `https://pruebas.planta14.com/magazine` da «Página no encontrada», no hay «Magazine» en el
   menú ni en la portada, y `https://pruebas.planta14.com/sitemap.xml` no lo nombra (en pruebas el sitemap está vacío
   porque la web no es indexable; se comprueba de verdad en el paso a planta14.com).
4. **Magazine en vista previa:** con una cuenta de la redacción, CMS → **Magazine** → **Crear nuevo**: título,
   entradilla, texto, tipo y autor. Pulsa **Guardar borrador** y después **Vista previa**: se ve con fondo oscuro, letra
   grande y la foto a todo el ancho. La portada con borradores está en
   `https://pruebas.planta14.com/vista-previa/magazine`. En una ventana privada, sin sesión, las dos dan «no
   encontrada». Borra la pieza de prueba (o déjala en borrador).
5. **Activar (solo si se quiere abrir ya):** con la cuenta de administración, **Globales → Magazine** → marca
   **Magazine activo**, ponle nombre y guarda. Al momento salen el enlace en el menú, `/magazine` y, si hay piezas
   publicadas, el bloque en la portada. Desmárcalo y guarda para volver a ocultarlo; da 404 otra vez al momento.

## Pruebas

| Prueba | Resultado |
|---|---|
| `npm test`, `typecheck`, `lint` (0 errores), `build`, caché de páginas | Superadas |
| Participación completa (`npm run test:participacion`), con el bloque nuevo `participacion-magazine` | Superada. «Carteles» falló una vez por un tiempo de espera del zoom de imagen con teclado (intermitente, sin relación) y pasó al repetirla |
| `participacion-pie` | Principios nuevos visibles; el texto provisional guardado se sustituye; un cambio de la administración se respeta |
| `participacion-magazine` | Nada de terceros antes de pulsar (YouTube sin cookies, Vimeo, iVoox, Spotify); magazine desactivado: 404, fuera del menú, la portada, el buscador, la API y el sitemap; vista previa solo con sesión; activado: aspecto en escritorio y móvil, caché y vaciado al publicar |
| Instalación (`test:instalacion`) | Superada. Falló primero porque la prueba usaba el 4 de diciembre de 2026 como fecha «futura» para un panel inactivo, y hoy es ese día; se cambió a 2099 (solo la prueba) |
| `shellcheck`, preproducción, configuración de pruebas, imagen de staging | Superadas |
| production-deploy-test, staging-e2e | Superadas (la primera vez Docker Hub no dejó descargar una imagen; repetidas, pasan) |
| CI | En verde en cada subida |

## Dudas resueltas por prudencia

1. **Principios sin tocar la base de datos:** el texto provisional guardado se sustituye solo al leerlo. Si la
   administración lo había cambiado, no se pisa.
2. **Magazine como colección propia** y no como tipo de noticia: así no puede colarse por error en ninguna lista del
   periódico, y no obliga a elegir concejo y sección.
3. **Activarlo es solo de la administración.** La redacción escribe, publica y ve la vista previa; abrirlo al público
   es una decisión editorial.
4. **Las piezas no llevan etiquetas ni van al boletín, al RSS ni a «Multimedia».** Se puede añadir más adelante si se
   quiere.
5. **Antes de pulsar «Reproducir» no hay miniatura del vídeo:** la de YouTube se descarga de sus servidores y ya les
   daría la visita del lector. El recuadro propio lleva el título que pone la redacción.
6. **iVoox:** se admite el enlace de un episodio (el que acaba en «…_rf_…_1.html»), no el de un programa entero, porque
   el reproductor de iVoox es por episodio.
