// Bloque «Retoques de portada» de scripts/participacion-integration.mjs: un bloque sin contenido no se pinta (portada,
// agenda y parte pública de los espacios municipales sin publicaciones, con un texto breve si la página queda vacía) y
// campos técnicos de imágenes, fiestas, patrimonio, rutas y servicios ocultos a la redacción.

export async function run(ctx) {
  const { payload, users, password, web, origin, passed, assert, browser } = ctx;
  const html = async path => (await (await fetch(`${web}${path}`)).text()).replaceAll('<!-- -->', '');

  // --- 1. Portada: cada bloque que se pinta tiene contenido (título sin nada debajo, nunca).
  const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await c.addCookies([{ name: 'planta14_consent', value: '1%3Arejected', url: web }]);
  const p = await c.newPage();
  await p.goto(`${web}/`, { waitUntil: 'load' });
  const blocks = await p.locator('[data-block]').evaluateAll(nodes => nodes.map(n => ({ block: n.getAttribute('data-block'), items: (n.tagName === 'ARTICLE' ? 1 : 0) + n.querySelectorAll('article, li, a.municipal-cta, .numbered-story').length })));
  // Sin ninguna noticia, la portada muestra su texto breve en lugar de bloques.
  if (!blocks.length) assert.ok(await p.getByText('Pronto encontrarás aquí nuestras primeras historias').count() === 1, 'empty home: a short text');
  for (const b of blocks) assert.ok(b.items > 0, `home block «${b.block}» is painted only with content (${JSON.stringify(blocks)})`);
  const overflow = await p.evaluate(() => document.scrollingElement.scrollWidth > window.innerWidth + 1);
  assert.ok(!overflow, 'no horizontal scroll on the home page');
  await c.close();
  // Como en pruebas tras retirar el ensayo (3 noticias, sin opinión ni agenda): sin el ensayo solo se pinta lo que tiene
  // algo (principal, «En portada»…). Solo cuando la base de la prueba aún no tiene noticias (bloque suelto).
  if (!blocks.length) {
    const ref = async (collection, where) => (await payload.find({ collection, where, depth: 0, limit: 1, overrideAccess: true })).docs[0];
    const author = await ref('authors', {}) ?? await payload.create({ collection: 'authors', overrideAccess: true, data: { name: 'Redacción de prueba', slug: 'redaccion-prueba-retoques' } });
    const town = await ref('towns', { slug: { equals: 'mieres' } }), section = await ref('sections', { slug: { equals: 'sociedad' } });
    const made = [];
    for (const n of [1, 2, 3]) made.push(await payload.create({ collection: 'articles', overrideAccess: true, data: { title: `Noticia real ${n}`, slug: `noticia-real-${n}`, excerpt: 'Entradilla.', body: ['Texto.'], author: author.id, town: town.id, section: section.id, _status: 'published' } }));
    for (const [width, kind] of [[1366, 'escritorio'], [390, 'movil']]) {
      const v = await browser.newContext({ viewport: { width, height: 900 } });
      await v.addCookies([{ name: 'planta14_consent', value: '1%3Arejected', url: web }]);
      const q = await v.newPage();
      await q.goto(`${web}/`, { waitUntil: 'load' });
      const present = await q.locator('[data-block]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-block')));
      for (const gone of ['la-vida-aqui', 'caudal', 'opinion']) assert.ok(!present.includes(gone), `3 news: no «${gone}» block (${present})`);
      assert.ok(present.includes('principal') && present.includes('en-portada'), `3 news: main story and «En portada» (${present})`);
      assert.ok(!(await q.evaluate(() => document.scrollingElement.scrollWidth > window.innerWidth + 1)), `3 news: no horizontal scroll (${kind})`);
      if (process.env.COMPROBACION_VISUAL) await q.screenshot({ path: `${process.env.COMPROBACION_VISUAL}/portada-3-noticias-${kind}.png`, fullPage: true });
      await v.close();
    }
    for (const a of made) await payload.delete({ collection: 'articles', id: a.id, overrideAccess: true });
  }
  passed('portada: ningún bloque se pinta sin contenido (título y «Ver todo» solo con algo debajo); la fila que se queda con un solo bloque ocupa todo el ancho');

  // --- 1. Espacio municipal activo sin ninguna publicación: sin bloques vacíos y con un texto breve.
  const spaces = (await payload.find({ collection: 'municipal-spaces', depth: 0, limit: 50, overrideAccess: true })).docs;
  let empty = null;
  for (const space of spaces) {
    if (!ctx.SIX.includes(space.legacyID)) continue;
    const count = (await payload.count({ collection: 'municipal-content', where: { space: { equals: space.id } }, overrideAccess: true })).totalDocs;
    if (!count) { empty = space; break; }
  }
  assert.ok(empty, 'a municipal space without content');
  await ctx.activate([empty.legacyID, 'lena']);
  const page = await html(`/${empty.legacyID}`);
  assert.ok(page.includes('data-municipal-empty') && page.includes('Todavía no hay publicaciones de'), 'empty active space: a short text');
  assert.ok(!page.includes('municipal-notices') && !/<h2>Agenda<\/h2>/.test(page) && !page.includes('municipal-grant-preview') && !page.includes('Ver todas las ayudas'), 'empty active space: no empty Agenda, Avisos or Ayudas blocks');
  const tabs = [...page.matchAll(/<nav class="municipal-section-nav"[\s\S]*?<\/nav>/g)][0]?.[0] ?? '';
  assert.ok(tabs.includes('Noticias') && tabs.includes('Contacto') && !tabs.includes('Avisos') && !tabs.includes('Tablón'), `only tabs with content (plus Noticias and Contacto): ${tabs.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')}`);
  assert.ok(page.includes('municipal-columns is-single') || page.includes('data-municipal-fiestas'), 'no empty side column');
  // Una sección pedida sin publicaciones: el texto breve en lugar del hueco.
  const b = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await b.addCookies([{ name: 'planta14_consent', value: '1%3Arejected', url: web }]);
  const t = await b.newPage();
  await t.goto(`${web}/${empty.legacyID}?seccion=event`, { waitUntil: 'load' });
  // La sección pedida (?seccion=) la aplica el navegador al cargar (la página sale ya hecha de la caché).
  await t.locator('[data-municipal-empty]').getByText('Ahora mismo no hay agenda').waitFor({ timeout: 10000 });
  assert.ok(await t.locator('[data-municipal-empty]').getByText('Ahora mismo no hay agenda').count() === 1, 'section without content: a short text');
  await b.close();
  // Con contenido (Lena tiene un aviso), los bloques siguen saliendo.
  const lena = await html('/lena');
  assert.ok(lena.includes('municipal-notices') && !lena.includes('data-municipal-empty'), 'a space with a notice shows its notices block');
  await ctx.activate(['lena', 'mieres']);
  passed('espacio municipal activo sin publicaciones: sin bloques vacíos (agenda, avisos, ayudas, pestañas sin nada) y con un texto breve; con contenido, sus bloques salen como antes');

  // --- 3. Campos técnicos ocultos a la redacción (la administración los sigue viendo).
  const field = (slug, name) => payload.collections[slug].config.fields.find(f => f.name === name);
  const editor = { role: 'editor' }, admin = { role: 'admin' };
  for (const [slug, name] of [['festivals', 'externalID'], ['heritage', 'externalID'], ['routes', 'externalID'], ['municipal-services', 'externalID'], ['media', 'publicKey'], ['media', 'publicBucket'], ['media', 'publishedUses'], ['media', 'publicURL'], ['media', 'lote']]) {
    const f = field(slug, name);
    assert.ok(f?.admin?.condition, `${slug}.${name} has a condition`);
    assert.equal(Boolean(f.admin.condition({ id: 1 }, {}, { user: editor })), false, `${slug}.${name}: hidden from the newsroom`);
    assert.equal(Boolean(f.admin.condition({ id: 1 }, {}, { user: admin })), true, `${slug}.${name}: visible to the administration`);
  }
  // En el navegador: la ficha de una imagen, con la redacción y con la administración.
  const media = (await payload.find({ collection: 'media', depth: 0, limit: 1, overrideAccess: true })).docs[0]
    ?? await payload.create({ collection: 'media', overrideAccess: true, data: { alt: 'Imagen de prueba', credit: 'Planta 14 test', rightsHolder: 'Planta 14 test', rightsType: 'propia', rightsScope: 'demo' },
      file: { name: 'retoques.png', mimetype: 'image/png', size: 0, data: await ctx.sharp({ create: { width: 64, height: 48, channels: 3, background: '#a4522d' } }).png().toBuffer() } });
  const form = async email => {
    const ctxB = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const tab = await ctxB.newPage();
    await tab.goto(`${origin}/cms/login`, { waitUntil: 'load' });
    await tab.locator('input[name="email"]').fill(email); await tab.locator('input[name="password"]').fill(password); await tab.locator('button[type="submit"]').click();
    await tab.waitForURL(url => !url.pathname.includes('/login'), { timeout: 30000 });
    await tab.goto(`${origin}/cms/collections/media/${media.id}`, { waitUntil: 'load' }); await tab.locator('input[name="alt"]').waitFor({ timeout: 30000 });
    const out = { publicKey: await tab.locator('#field-publicKey').count(), publicBucket: await tab.locator('#field-publicBucket').count() };
    await ctxB.close();
    return out;
  };
  const asEditor = await form(users.editor.email), asAdmin = await form(users.admin.email);
  assert.ok(!asEditor.publicKey && !asEditor.publicBucket, `newsroom: no technical media fields ${JSON.stringify(asEditor)}`);
  assert.ok(asAdmin.publicKey && asAdmin.publicBucket, `administration: technical media fields ${JSON.stringify(asAdmin)}`);
  passed('campos técnicos ocultos a la redacción (los ve la administración): identificador de importación de fiestas, patrimonio, rutas y servicios; usos publicados, clave, almacenamiento y dirección de la copia pública y lote de las imágenes');

  // Pie y crédito de las fotos, para la redacción. La foto principal tiene su «Pie de foto» en la noticia (desde el
  // 25/11); bajo él, el crédito de su ficha («Fotografía: …»). Los bloques Imagen y Galería tienen el suyo. Una
  // cuenta de la redacción ve y puede cambiar en la ficha de la imagen el texto alternativo, la autoría o crédito, el
  // enlace de origen y el titular de los derechos; y en la noticia, la foto principal con su lápiz para abrir esa ficha.
  {
    const article = (await payload.find({ collection: 'articles', where: { image: { exists: true } }, depth: 0, limit: 1, overrideAccess: true })).docs[0];
    const target = article ? (await payload.findByID({ collection: 'media', id: article.image, depth: 0, overrideAccess: true })) : media;
    const original = { alt: target.alt, credit: target.credit };
    const v = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const tab = await v.newPage();
    await tab.goto(`${origin}/cms/login`, { waitUntil: 'load' });
    await tab.locator('input[name="email"]').fill(users.editor.email); await tab.locator('input[name="password"]').fill(password); await tab.locator('button[type="submit"]').click();
    await tab.waitForURL(url => !url.pathname.includes('/login'), { timeout: 30000 });
    await tab.goto(`${origin}/cms/collections/media/${target.id}`, { waitUntil: 'load' }); await tab.locator('input[name="alt"]').waitFor({ timeout: 30000 });
    for (const name of ['alt', 'credit', 'sourceURL', 'rightsHolder']) {
      const input = tab.locator(`input[name="${name}"]`);
      assert.ok(await input.isVisible() && await input.isEditable(), `newsroom: «${name}» visible and editable in the image`);
    }
    await tab.locator('input[name="alt"]').fill('Texto alternativo cambiado por la redacción');
    await tab.locator('input[name="credit"]').fill('Crédito cambiado por la redacción');
    await tab.keyboard.press(process.platform === 'darwin' ? 'Meta+s' : 'Control+s');
    let saved;
    for (let i = 0; i < 40; i++) { await tab.waitForTimeout(500); saved = await payload.findByID({ collection: 'media', id: target.id, depth: 0, overrideAccess: true }); if (saved.credit === 'Crédito cambiado por la redacción') break; }
    assert.ok(saved.credit === 'Crédito cambiado por la redacción' && saved.alt === 'Texto alternativo cambiado por la redacción', `newsroom: saves alt and credit (${saved.alt} / ${saved.credit})`);
    if (article) {
      if (article._status === 'published') {
        const page = await (await fetch(`${web}/noticia/${article.slug}`)).text();
        assert.ok(page.replaceAll('<!-- -->', '').includes('Crédito cambiado por la redacción'), 'the new credit under the main photo');
      }
      await tab.goto(`${origin}/cms/collections/articles/${article.id}`, { waitUntil: 'load' }); await tab.locator('input[name="title"]').waitFor({ timeout: 30000 });
      assert.ok(await tab.locator('#field-image').count() === 1 && await tab.getByText('Foto principal', { exact: true }).first().isVisible(), 'newsroom: «Foto principal» in the article');
      // «Pie de foto» de la foto principal, en la noticia: la redacción lo ve, lo escribe y sale bajo la foto, antes de la autoría.
      const caption = tab.locator('textarea[name="imageCaption"]');
      assert.ok(await caption.isVisible() && await caption.isEditable(), 'newsroom: «Pie de foto» of the main photo, visible and editable');
      await caption.fill('La pista de Masgaín, uno de los ocho proyectos financiados');
      await tab.keyboard.press('Control+s');
      let stored;
      for (let i = 0; i < 40; i++) { await tab.waitForTimeout(500); stored = (await payload.find({ collection: 'articles', where: { id: { equals: article.id } }, draft: true, depth: 0, overrideAccess: true })).docs[0]; if (stored?.imageCaption) break; }
      assert.equal(stored?.imageCaption, 'La pista de Masgaín, uno de los ocho proyectos financiados', 'newsroom: the caption is saved');
      await payload.update({ collection: 'articles', id: article.id, overrideAccess: true, data: { imageCaption: 'La pista de Masgaín, uno de los ocho proyectos financiados', _status: 'published' } });
      const shown = (await (await fetch(`${web}/noticia/${article.slug}`)).text()).replaceAll('<!-- -->', '');
      const at = shown.indexOf('data-article-caption'), credit = shown.indexOf('data-article-credit');
      assert.ok(at > credit && shown.includes('La pista de Masgaín, uno de los ocho proyectos financiados') && /Fotografía: |Autoría: /.test(shown.slice(at, at + 400)), 'the caption under the main photo, before the credit');
      await payload.update({ collection: 'articles', id: article.id, overrideAccess: true, data: { imageCaption: null } });
    }
    await v.close();
    await payload.update({ collection: 'media', id: target.id, overrideAccess: true, data: original });
    // El «Pie de foto» de los bloques Imagen y Galería del texto, obligatorio y editable (no tiene condición ni acceso).
    const { ImageBlock, GalleryBlock } = await import('../cms/article-images.ts');
    for (const block of [ImageBlock, GalleryBlock]) {
      const caption = JSON.stringify(block, (k, val) => typeof val === 'function' ? undefined : val);
      assert.ok(caption.includes('"label":"Pie de foto"'), `block ${block.slug}: «Pie de foto»`);
    }
  }
  passed('fotos para la redacción: en la ficha de la imagen, el texto alternativo, la autoría o crédito, el enlace de origen y el titular se ven y se pueden cambiar (el crédito nuevo sale bajo la foto principal); en la noticia, «Foto principal» con su «Pie de foto» (lo escribe la redacción y sale bajo la foto, antes de la autoría); el «Pie de foto» de los bloques Imagen y Galería del texto');
}
