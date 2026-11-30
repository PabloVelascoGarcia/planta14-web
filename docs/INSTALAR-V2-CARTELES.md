# Instalar carteles, biblioteca, aviso de fuentes y preparación de planta14.com

Para Claude Code en el PC de Pablo (Code local), con el agente SSH cargado.

Rama **`desarrollo/planta14-v2-retoques-portada`**, sobre **`c133547`** (lo instalado en pruebas). No se han tocado
`main`, `mejora/presentacion-la-voz` ni el servidor. Sin PR.

**Commit a desplegar: `8686318`** (`868631812d2dc005139618747e65eb6fcab9e580`).

- **Dos migraciones, solo de esquema, que no modifican ningún dato:**
  - `20261130_140645_material_difusion`: añade el valor «Material de difusión» a la lista de tipos de derechos de las
    imágenes. Ninguna imagen cambia.
  - `20261130_150000_fuentes_caidas`: añade una columna vacía a la tabla de estado de las fuentes de «Útil» (desde
    cuándo falla cada una).
- **Caddy no cambia** en pruebas. La parte C se queda **inactiva**: la configuración de producción solo se activa
  cambiando el `.env` el día del paso (`docs/PASO-A-PLANTA14.md`). Pruebas sigue igual: con contraseña, sin indexar y
  con sus direcciones.
- **No cambia ninguna imagen existente.** El cartel de Santa Lucía se corrige a mano (comprobación 3).
- No hay pasos después del despliegue.

## Qué cambia

### A. Carteles e imágenes de terceros

| Punto | Cambio |
|---|---|
| 1. Tipo de imagen | «Cartel o gráfico» (antes «Gráfico, cartel o ilustración (hecho por personas)»): carteles, programas y gráficos de terceros, también hechos con IA, **sin rótulo de IA**. La ayuda dice «Carteles, programas o gráficos, también si el organizador los hizo con IA. No llevan rótulo de IA.». En «Ilustración generada con IA» ya no pone «Su uso lo decide la dirección»: decide cada redactor según la norma del manual. |
| 2. Autoría y derechos | Con «Cartel o gráfico», el campo se llama «Procedencia (quién lo difunde u organiza)», con su ayuda («por ejemplo Comisión de fiestas de Santa Lucía»), y en la web sale **«Cartel: …»** (noticia, portada, bloques Imagen y Galería, ficha de fiesta). Nuevo tipo de derechos **«Material de difusión»**. El titular, el organizador sin más. |
| 3. Ver en grande | Carteles, gráficos e imágenes con «Mostrar entera» se abren completos en una capa al pulsarlos: foto principal de la noticia, bloque Imagen del texto y ficha de la fiesta (las galerías ya lo hacían). Se cierra con la X, con Escape o pulsando fuera; en el móvil ocupa la pantalla y se puede ampliar con los dedos; con teclado, Tab hasta la imagen y Enter, y el foco vuelve a la imagen al cerrar. |
| 4. Cambiar el tipo | Una imagen guardada como IA: la redacción no puede cambiarle el tipo; **la administración sí**, y queda en **Auditoría** con quién, cuándo y «de “Ilustración generada con IA” a “…”». |
| 5. Manual | «Carteles y material de terceros» (norma, cómo rellenar procedencia y derechos, ver en grande); en la norma de IA, las recreaciones de proyectos difundidas por instituciones (rótulo de IA y pie «Recreación del proyecto … difundida por …»); para la administración, el cambio de tipo. Capturas regeneradas. |

### B. Pendientes menores

| Punto | Cambio |
|---|---|
| 6. Biblioteca de imágenes | En Imágenes: búsqueda por texto alternativo, autoría o crédito y titular; filtros rápidos arriba (tipo de imagen, tipo de derechos y «sin usar en ninguna publicación»); las más recientes primero, con la fecha de subida en la lista. Para la redacción y la administración. El manual explica cómo describir las fotos de archivo. |
| 7. Fuentes externas caídas | Si una fuente de «Útil» (AEMET, 112, BDNS, BOE, DGT) lleva **más de 24 horas** fallando: aviso en el inicio del CMS y una línea en el resumen de las 8:00, **solo para la administración** (nada a la redacción ni a los ayuntamientos). Si la fuente dice que la clave ha caducado o no es válida (la de AEMET caduca cada 3 meses), el aviso lo dice con esas palabras. Sigue el correo inmediato a la administración que ya existía. |

### C. Preparación del paso a planta14.com (inactiva en pruebas)

| Punto | Cambio |
|---|---|
| 8. Configuración por dominio | Ya la daba el `.env` (`SITE_DOMAIN`, `PREPRODUCTION_AUTH`, `SITE_INDEXABLE`, www y dominio anterior). Comprobado que todas las direcciones absolutas salen de él, sin dominios escritos en el código (prueba nueva `tests/dominio.test.mjs`). `pruebas.planta14.com` → 301 a planta14.com tras el paso. Nuevo `infra/deploy/ensayo-dominio.sh` para el ensayo general sin tocar el DNS. |
| 9. Buscadores | `sitemap.xml` con fiestas, cartas, normas y textos legales además de lo que ya tenía; `sitemap-noticias.xml` (48 horas) ya existía; `robots.txt` solo los enlaza en producción. `NewsArticle` con la fecha real de última modificación; `NewsMediaOrganization` y `WebSite` en la portada. La política de cookies incluye la cookie del panel municipal. |
| 10. Guía | `docs/PASO-A-PLANTA14.md`. |
| 11. Prueba de carga | `scripts/prueba-carga.mjs` (guía, apartado 7). |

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

Debe decir `/api/health: ok`, sin mantenimiento ni restauración pendiente, y la versión `c133547`.

**2. Fijar el commit y desplegar:**

```bash
git fetch origin desarrollo/planta14-v2-retoques-portada
```

```bash
git checkout --detach 868631812d2dc005139618747e65eb6fcab9e580
```

```bash
bash infra/deploy/deploy.sh --env-file infra/.env.production 868631812d2dc005139618747e65eb6fcab9e580
```

```bash
echo "código: $?"
```

Debe terminar en «Desplegada», con código 0, y decir «Migraciones aplicadas: 20261130_140645_material_difusion,
20261130_150000_fuentes_caidas».

**3. Estado otra vez:**

```bash
bash infra/deploy/status.sh --env-file infra/.env.production
```

Debe decir `/api/health: ok` y la versión `8686318`.

**4. Si algo falla:** si `deploy.sh` terminó con código 1 o 2, sigue lo que dice. Si fue bien pero algo no funciona,
vuelve a `c133547` **sin deshacer las migraciones**. La versión anterior no usa la columna nueva. El valor «Material de
difusión» lo lee sin problema en las imágenes que ya lo tengan, aunque no lo ofrezca al elegir.

```bash
git checkout --detach c13354769f63fef5a5d899eabe1a646e24a63a4f
```

```bash
bash infra/deploy/deploy.sh --env-file infra/.env.production c13354769f63fef5a5d899eabe1a646e24a63a4f
```

## Comprobaciones después del despliegue

1. **Pruebas sigue igual:** pide la contraseña común; `https://pruebas.planta14.com/robots.txt` dice
   `Disallow: /`.
2. **Tipo de imagen:** en una imagen, «Tipo de imagen» ofrece «Fotografía», «Cartel o gráfico» e «Ilustración
   generada con IA», con la ayuda nueva. Con «Cartel o gráfico», el campo de autoría pasa a «Procedencia (quién lo
   difunde u organiza)». «Tipo de derechos» incluye «Material de difusión».
3. **Cartel de Santa Lucía (a mano):** con tu cuenta de administración, abre su imagen en Imágenes. Cambia el tipo a
   «Cartel o gráfico», pon en procedencia la comisión y en derechos «Material de difusión», y guarda. En la noticia,
   ya sin el rótulo de IA y con «Cartel: …». En **Auditoría** aparece el cambio de tipo con tu nombre.
4. **Ver en grande:** pulsa el cartel en la noticia (y en la ficha de la fiesta, si lo tiene). Se abre en grande y se
   cierra con la X, con Escape y pulsando fuera. Pruébalo también en el móvil.
5. **Redacción:** con una cuenta de la redacción, intenta cambiar el tipo de una imagen marcada como IA. Debe decir que
   solo la administración puede.
6. **Biblioteca:** en Imágenes, con una cuenta de la redacción, prueba los filtros de arriba («Cartel o gráfico»,
   «Material de difusión», «Sin usar en ninguna publicación») y busca por un crédito.
7. **Fuentes:** con tu cuenta de administración, el inicio del CMS solo muestra el aviso rojo «Fuentes externas de
   “Útil” que llevan más de 24 horas fallando» si alguna falla de verdad. Con una cuenta de la redacción, nunca.
8. **Ayuda del CMS:** el apartado «Carteles y material de terceros», las recreaciones en la norma de IA y la biblioteca
   de imágenes.

## Pruebas

Batería reducida y, como hay migraciones y cambios en `infra/`, también `production-deploy-test.sh` y las pruebas de
dominio y contraseña común. Todo superado:

| Suite | Resultado |
|---|---|
| **`production-deploy-test.sh`** | **SUPERADO** (despliegue con las dos migraciones nuevas, mantenimiento, vuelta atrás y restauración asistida) |
| `npm test` | 12 PASS (11 y la nueva de configuración por dominio) |
| Tipos | sin errores |
| Lint | 0 errores (31 avisos: los 29 de antes y 2 de `<img>` en la capa de ver en grande, a propósito como en el resto de la web) |
| Compilación | correcta (manuales generados) |
| Instalación | 16 PASS |
| Participación (CMS, panel y seguridad: todos los bloques) | **77 PASS** (las 72 anteriores y 5 nuevas de `participacion-carteles`), con las capturas regeneradas |
| `shellcheck` de `infra/deploy` (incluido `ensayo-dominio.sh`) | sin avisos |
| `preproduccion-test.sh` (contraseña común, www y dominio anterior con HTTP real) | 20 OK |
| `pruebas-config-test.sh` (configuración de pruebas y de producción del `.env`, Compose y Caddy) | 30 OK |
| `staging-e2e` | 9 PASS, SUPERADO |
| Limpieza | 0 volúmenes nuevos |
| `ensayo-dominio.sh` | probado en local con una web sustituta: 5 OK y se quita solo |
| `prueba-carga.mjs` | probado en local (5 lectores, 15 s): informe y umbrales correctos |

**Pruebas nuevas** (`participacion-carteles`):
- un cartel no lleva rótulo de IA y sale «Cartel: …»; se abre en grande y se cierra con la X, con Escape y pulsando
  fuera, con teclado, en ordenador y móvil, en la noticia, el texto y la fiesta;
- un editor no puede cambiar el tipo de una imagen de IA y un administrador sí, con constancia en Auditoría;
- los filtros y la búsqueda de la biblioteca funcionan para un editor;
- el aviso de fuente caída solo lo ve la administración, en el inicio y en el resumen.

`tests/dominio.test.mjs` comprueba lo de la configuración por dominio: con la de pruebas no cambia nada; con la de
producción desaparece el noindex y las direcciones son de planta14.com. La contraseña común la comprueban
`preproduccion-test.sh` y `pruebas-config-test.sh`.

En la primera pasada, la participación falló por dos causas. La primera, un proceso de un ensayo anterior que ocupaba
su puerto. La segunda, un fallo real: la capa de «ver en grande» duplicaba la imagen dentro de la ficha de la fiesta.
Se corrigió (la capa solo existe mientras está abierta) y la participación completa y `staging-e2e` se repitieron
sobre `e35a2de`. Después, `8686318` solo movió la ayuda del buscador de la ficha a la lista de Imágenes; se repitieron
la compilación, tipos, lint, `npm test` y los bloques de redacción y carteles.

**Memoria de compilación** (mismo método): 1.768 MiB, frente a 1.724 MiB de `c133547` (+2,6 %, dentro de la variación
habitual).

## Dudas resueltas por prudencia

1. **«Sin usar en ninguna publicación»** cuenta las publicaciones **publicadas**: una imagen que solo está en un
   borrador sale como «sin usar».
2. **Ver en grande** se aplica a carteles, gráficos y a lo marcado como «Mostrar entera». No a las fotos verticales,
   que ya se ven enteras pero no están marcadas como cartel.
3. **Cambio de tipo desde IA:** la administración puede pasarla a cualquier tipo. La redacción puede seguir marcando
   una imagen como IA y cambiar entre fotografía y cartel.
4. **Vuelta atrás de «Material de difusión»:** la migración no quita el valor al deshacerla, para no tener que
   cambiar imágenes que ya lo usen.
5. **Fuentes caídas:** se cuentan las 24 horas desde el último dato bueno; si una fuente no ha respondido nunca, desde
   su primer fallo. AEMET solo cuenta si su clave está configurada.
6. **Correo inmediato:** el que ya recibía la administración al fallar una fuente (como mucho cada 12 horas) se
   mantiene; el aviso nuevo es el del CMS y el resumen.
7. **Ensayo general:** el segundo Caddy temporal solo escucha en el propio servidor (127.0.0.1) y se quita solo al
   terminar. No toca la web, la base de datos ni los certificados reales.
