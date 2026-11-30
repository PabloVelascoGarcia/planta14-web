// Bloque «Carteles, biblioteca y fuentes» de scripts/participacion-integration.mjs (encargo del 30/11): carteles y
// gráficos de terceros sin rótulo de IA, con «Cartel: …» y vistos en grande; tipo de una imagen de IA (solo la
// administración lo cambia, con Auditoría); filtros de la biblioteca de Imágenes para la redacción; aviso de fuentes
// externas caídas solo para la administración.
import path from 'node:path';

export async function run(ctx) {
  const { payload, users, password, web, origin, page, passed, assert, browser, sharp, directory, mails } = ctx;
  await ctx.activate(['lena', 'mieres']);
  const editor = { user: users.editor, overrideAccess: false }, admin = { user: users.admin, overrideAccess: false };
  const one = async (collection, slug) => (await payload.find({ collection, where: { slug: { equals: slug } }, overrideAccess: true, depth: 0 })).docs[0];
  const [mieres, lena, sociedad] = [await one('towns', 'mieres'), await one('towns', 'lena'), await one('sections', 'sociedad')];
  const author = (await payload.find({ collection: 'authors', limit: 1, overrideAccess: true })).docs[0]
    ?? await payload.create({ collection: 'authors', overrideAccess: true, data: { name: 'Redacción', slug: 'redaccion-carteles' } });
  let n = 0;
  const image = async (width, height, data) => {
    const file = path.join(directory, `carteles-${++n}.jpg`);
    await sharp({ create: { width, height, channels: 3, background: ['#aa3322', '#335599', '#557766'][n % 3] } }).jpeg().toFile(file);
    return payload.create({ collection: 'media', ...editor, filePath: file, data: { alt: `Imagen de carteles ${n}`, credit: `Autoría ${n}`, rightsHolder: 'Planta 14', rightsType: 'propia', rightsConfirm: true, ...data } });
  };
  const text = t => ({ type: 'paragraph', direction: 'ltr', format: '', indent: 0, version: 1, textFormat: 0, textStyle: '', children: [{ type: 'text', text: t, format: 0, detail: 0, mode: 'normal', style: '', version: 1 }] });
  const block = fields => ({ type: 'block', version: 2, format: '', fields: { id: Math.random().toString(16).slice(2, 26), blockName: '', ...fields } });
  const body = (...children) => ({ root: { type: 'root', direction: 'ltr', format: '', indent: 0, version: 1, children } });
  const html = async p => (await page(`${web}${p}`)).replaceAll('<!-- -->', '');

  // --- 1 y 2. Cartel o gráfico: tipo, procedencia, «Material de difusión», sin rótulo de IA y «Cartel: …».
  const kind = payload.collections.media.config.fields.find(f => f.name === 'imageKind');
  assert.deepEqual(kind.options.map(o => o.label), ['Fotografía', 'Cartel o gráfico', 'Ilustración generada con IA']);
  assert.ok(kind.admin.description.includes('Carteles, programas o gráficos, también si el organizador los hizo con IA. No llevan rótulo de IA.') && kind.admin.description.includes('Lo decide cada redactor') && !kind.admin.description.includes('dirección'), 'type help');
  assert.ok(payload.collections.media.config.fields.find(f => f.name === 'rightsType').options.some(o => (o.value ?? o) === 'difusion'), '«Material de difusión»');
  const poster = await image(1240, 1754, { imageKind: 'grafico', alt: 'Cartel de las fiestas de Santa Lucía', credit: 'Comisión de fiestas de Santa Lucía', rightsHolder: 'Comisión de fiestas de Santa Lucía', rightsType: 'difusion' });
  assert.equal(poster.rightsType, 'difusion');
  const wide = await image(1600, 900, { imageKind: 'grafico', alt: 'Gráfico del presupuesto', credit: 'Ayuntamiento de Mieres', rightsHolder: 'Ayuntamiento de Mieres', rightsType: 'difusion' });
  const posterArticle = await payload.create({ collection: 'articles', ...editor, data: { title: 'Santa Lucía presenta su cartel', excerpt: 'Entradilla.', author: author.id, town: mieres.id, section: sociedad.id, _status: 'published', image: poster.id, imagePoster: true,
    body: body(text('Antes del gráfico.'), block({ blockType: 'imagen', image: wide.id, caption: 'Presupuesto por áreas', credit: '' }), text('Después.')) } });
  const articleHtml = await html(`/noticia/${posterArticle.slug}`);
  assert.ok(!articleHtml.includes('data-ai-label') && !articleHtml.includes('Ilustración generada con IA'), 'a poster never carries the AI label');
  assert.ok(articleHtml.includes('Cartel: Comisión de fiestas de Santa Lucía') && articleHtml.includes('Cartel: Ayuntamiento de Mieres') && !articleHtml.includes('Fotografía: Comisión'), '«Cartel: …» under the poster and the graphic');
  assert.ok((articleHtml.match(/data-image-zoom="true"/g) ?? []).length >= 2, `poster and graphic can be seen in big: ${(articleHtml.match(/data-image-zoom[^ >]*/g) ?? []).join(' ')}`);
  // En el CMS: con «Cartel o gráfico», «Autoría o crédito» habla de procedencia.
  {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const t = await c.newPage();
    await t.goto(`${origin}/cms/login`, { waitUntil: 'load' });
    await t.locator('input[name="email"]').fill(users.editor.email); await t.locator('input[name="password"]').fill(password); await t.locator('button[type="submit"]').click();
    await t.waitForURL(u => !u.pathname.includes('/login'), { timeout: 30000 });
    await t.goto(`${origin}/cms/collections/media/${poster.id}`, { waitUntil: 'load' }); await t.locator('input[name="alt"]').waitFor({ timeout: 30000 });
    assert.ok(await t.getByText('Procedencia (quién lo difunde u organiza)').count() >= 1 && await t.locator('[data-credit-help]').getByText('Comisión de fiestas de Santa Lucía').count() === 1, 'credit label and help for posters');
    await c.close();
  }
  passed('carteles (tipo y autoría): «Cartel o gráfico» para carteles, programas y gráficos de terceros, también hechos con IA, sin rótulo de IA; la IA la decide cada redactor; con cartel, «Procedencia (quién lo difunde u organiza)» y en la web «Cartel: …»; «Material de difusión» en el tipo de derechos');

  // --- 3. Ver en grande: noticia (cartel y gráfico del texto) y fiesta, en ordenador y móvil; X, Escape y fuera.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const fiesta = await payload.create({ collection: 'festivals', ...editor, data: { name: 'Santa Lucía de prueba', village: 'Mieres', town: mieres.id, startDate: `${today}T12:00:00.000Z`, endDate: `${today}T12:00:00.000Z`,
    image: poster.id, recurring: true, organizer: 'Comisión', _status: 'published' } });
  for (const [width, height, kind] of [[1366, 900, 'desktop'], [390, 844, 'mobile']]) {
    const c = await browser.newContext({ viewport: { width, height }, ...(kind === 'mobile' ? { hasTouch: true, deviceScaleFactor: 2 } : {}) });
    await c.addCookies([{ name: 'planta14_consent', value: '1%3Arejected', url: web }]);
    const t = await c.newPage();
    for (const [where, url] of [['article', `/noticia/${posterArticle.slug}`], ['fiesta', `/fiestas/${fiesta.slug}`]]) {
      await t.goto(`${web}${url}`, { waitUntil: 'load' });
      const trigger = t.locator('[data-image-zoom]').first(), dialog = t.locator('[data-image-zoom-dialog]').first();
      for (const how of ['x', 'escape', 'outside']) {
        await trigger.click();
        await dialog.waitFor({ state: 'visible' });
        assert.ok(await dialog.evaluate(d => d.open) && await dialog.locator('img').evaluate(img => img.getBoundingClientRect().width > 100), `${kind} ${where}: opens in big`);
        assert.equal(await t.evaluate(() => document.activeElement?.hasAttribute('data-image-zoom-close')), true, `${kind} ${where}: focus on the close button`);
        if (how === 'x') await dialog.locator('[data-image-zoom-close]').click();
        else if (how === 'escape') await t.keyboard.press('Escape');
        else await t.mouse.click(5, height - 5);
        await t.waitForFunction(() => !document.querySelector('[data-image-zoom-dialog]')?.open);
        assert.equal(await t.evaluate(() => document.activeElement?.hasAttribute('data-image-zoom')), true, `${kind} ${where}: focus back on the image after ${how}`);
      }
      // Con teclado: Tab hasta la imagen y Enter.
      await trigger.focus(); await t.keyboard.press('Enter'); await dialog.waitFor({ state: 'visible' }); await t.keyboard.press('Escape');
      assert.ok(!(await t.evaluate(() => document.scrollingElement.scrollWidth > window.innerWidth + 1)), `${kind} ${where}: no horizontal scroll`);
    }
    await c.close();
  }
  passed('ver en grande: carteles, gráficos e imágenes «Mostrar entera» en la noticia, el texto y la ficha de la fiesta se abren completos en una capa; se cierra con la X, con Escape y pulsando fuera, con el foco bien llevado y con teclado, en ordenador y móvil');

  // --- 4. Tipo de una imagen de IA: la redacción no lo cambia; la administración sí, con constancia en Auditoría.
  const ai = await image(1600, 1000, { imageKind: 'ia', alt: 'Cartel marcado como IA por error', credit: 'Comisión' });
  await assert.rejects(payload.update({ collection: 'media', id: ai.id, ...editor, data: { imageKind: 'grafico' } }), /solo la administración/, 'newsroom cannot change an AI image');
  assert.equal((await payload.findByID({ collection: 'media', id: ai.id, overrideAccess: true })).imageKind, 'ia');
  const changed = await payload.update({ collection: 'media', id: ai.id, ...admin, data: { imageKind: 'grafico' } });
  assert.equal(changed.imageKind, 'grafico', 'administration changes it');
  const log = (await payload.find({ collection: 'audit-log', overrideAccess: true, sort: '-createdAt', limit: 1, where: { and: [{ targetCollection: { equals: 'media' } }, { documentID: { equals: String(ai.id) } }, { action: { equals: 'update' } }] } })).docs[0];
  assert.ok(log && log.reason?.includes('de «Ilustración generada con IA» a «Cartel o gráfico»') && log.userEmail === users.admin.email, `audit entry: ${JSON.stringify(log)}`);
  passed('tipo de imagen: una imagen guardada como IA no la puede cambiar la redacción; la administración sí, y queda en Auditoría quién, cuándo y de qué tipo a qué tipo');

  // --- 6. Biblioteca de imágenes: búsqueda y filtros para la redacción.
  const unused = await image(800, 600, { alt: 'Castillete del pozo Santa Bárbara al atardecer, archivo', credit: 'Archivo Planta 14', rightsHolder: 'Planta 14' });
  {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const t = await c.newPage();
    await t.goto(`${origin}/cms/login`, { waitUntil: 'load' });
    await t.locator('input[name="email"]').fill(users.editor.email); await t.locator('input[name="password"]').fill(password); await t.locator('button[type="submit"]').click();
    await t.waitForURL(u => !u.pathname.includes('/login'), { timeout: 30000 });
    await t.goto(`${origin}/cms/collections/media`, { waitUntil: 'load' });
    await t.locator('[data-media-filters]').waitFor({ timeout: 30000 });
    const rows = async () => { await t.waitForTimeout(1200); return t.locator('.table tbody tr').allInnerTexts(); };
    await t.locator('[data-media-filter="imageKind"]').selectOption('grafico');
    await t.waitForURL(u => u.search.includes('imageKind'));
    let list = await rows();
    assert.ok(list.length >= 2 && list.some(r => r.includes('Gráfico del presupuesto')) && !list.some(r => r.includes('Castillete')), `filter by type: ${list.length}`);
    await t.locator('[data-media-filter="rightsType"]').selectOption('difusion');
    await t.waitForURL(u => u.search.includes('rightsType'));
    list = await rows();
    assert.ok(list.some(r => r.includes('Cartel de las fiestas de Santa Lucía')) && list.every(r => !r.includes('Imagen de carteles')), 'filter by type and rights');
    await t.locator('[data-media-filter="imageKind"]').selectOption('');
    await t.waitForURL(u => !u.search.includes('imageKind'));
    await t.locator('[data-media-filter="rightsType"]').selectOption('');
    await t.waitForURL(u => !u.search.includes('rightsType'));
    await t.locator('[data-media-filter="unused"]').click();
    await t.waitForURL(u => u.search.includes('publishedUses'));
    list = await rows();
    assert.ok(list.some(r => r.includes('Castillete')) && !list.some(r => r.includes('Cartel de las fiestas de Santa Lucía')), `unused only (the poster is published): ${JSON.stringify(list.map(r => r.slice(0, 60)))} uses=${(await payload.findByID({ collection: 'media', id: poster.id, overrideAccess: true })).publishedUses}`);
    // Búsqueda por crédito y por titular (y la primera, la más reciente).
    await t.goto(`${origin}/cms/collections/media?search=${encodeURIComponent('Archivo Planta 14')}`, { waitUntil: 'load' });
    list = await rows();
    assert.ok(list.length >= 1 && list[0].includes('Castillete'), 'search by credit');
    await t.goto(`${origin}/cms/collections/media`, { waitUntil: 'load' });
    list = await rows();
    assert.ok(list[0].includes('Castillete'), 'newest first');
    await c.close();
  }
  const search = await payload.find({ collection: 'media', ...editor, where: { or: ['alt', 'credit', 'rightsHolder'].map(f => ({ [f]: { like: 'Santa Lucía' } })) } });
  assert.ok(search.docs.some(d => d.id === poster.id), 'search fields');
  void unused;
  passed('biblioteca de Imágenes (redacción): búsqueda por texto alternativo, crédito y titular; filtros por tipo de imagen, tipo de derechos y «sin usar en ninguna publicación»; las más recientes primero');

  // --- 7. Fuentes externas caídas más de 24 horas: aviso solo para la administración (inicio del CMS y resumen).
  const { sql } = await import('@payloadcms/db-postgres');
  const db = query => payload.db.drizzle.execute(query);
  const saved = (await db(sql`SELECT * FROM external_cache WHERE key IN ('boe:empleo', 'dgt:pajares')`)).rows;
  await db(sql`INSERT INTO external_cache (key, value, checked_at, error, attempts, failing_since) VALUES ('boe:empleo', NULL, now(), 'HTTP 503 en www.boe.es', 3, now() - interval '30 hours')
    ON CONFLICT (key) DO UPDATE SET error = EXCLUDED.error, failing_since = EXCLUDED.failing_since, checked_at = now()`);
  await db(sql`INSERT INTO external_cache (key, value, checked_at, error, attempts, failing_since) VALUES ('dgt:pajares', NULL, now(), 'HTTP 503 en nap.dgt.es', 1, now() - interval '2 hours')
    ON CONFLICT (key) DO UPDATE SET error = EXCLUDED.error, failing_since = EXCLUDED.failing_since, checked_at = now()`);
  const { failingSources, failingSourceLine } = await import('../lib/util-sources.ts');
  const failing = await failingSources();
  assert.ok(failing.some(s => s.key === 'boe:empleo') && !failing.some(s => s.key === 'dgt:pajares'), `only more than 24 hours: ${JSON.stringify(failing)}`);
  assert.match(failingSourceLine({ key: 'aemet:33036', label: 'AEMET: predicción de Mieres', error: 'AEMET: la clave ha caducado o no es válida (API key invalido)', since: new Date().toISOString(), keyProblem: true }), /AEMET: predicción de Mieres: la clave ha caducado o no es válida desde el /);
  const dashboard = async email => (await (await fetch(`${web}/cms`, { headers: { Cookie: await ctx.signIn(email), 'Sec-Fetch-Site': 'same-origin' } })).text()).replaceAll('<!-- -->', '');
  const adminHome = await dashboard(users.admin.email), editorHome = await dashboard(users.editor.email);
  assert.ok(adminHome.includes('data-failing-sources') && adminHome.includes('BOE: oposiciones y concursos: no responde desde el'), 'administration: notice in the CMS home');
  assert.ok(!editorHome.includes('data-failing-sources') && !editorHome.includes('BOE: oposiciones'), 'newsroom: no notice');
  const { sendDailyDigests } = await import('../cms/newsroom.ts');
  const before = (await mails()).length;
  await sendDailyDigests(payload);
  const sent = (await mails()).slice(before);
  const adminMail = sent.find(m => m.to === users.admin.email);
  assert.ok(adminMail && adminMail.text.includes('Solo para la administración. Fuentes externas de «Útil» con más de 24 horas fallando') && adminMail.text.includes('BOE: oposiciones y concursos'), `administration: line in the 8:00 summary\n${adminMail?.text}`);
  assert.ok(sent.filter(m => m.to !== users.admin.email).every(m => !m.text.includes('Fuentes externas')), 'nobody else gets it (newsroom or town halls)');
  await db(sql`DELETE FROM external_cache WHERE key IN ('boe:empleo', 'dgt:pajares')`);
  for (const row of saved) await db(sql`INSERT INTO external_cache (key, value, fetched_at, checked_at, error, notified_at, attempts, failing_since) VALUES (${row.key}, ${row.value === null ? null : JSON.stringify(row.value)}::jsonb, ${row.fetched_at}, ${row.checked_at}, ${row.error}, ${row.notified_at}, ${row.attempts}, ${row.failing_since})`);
  passed('fuentes externas: si una lleva más de 24 horas fallando, aviso en el inicio del CMS y línea en el resumen de las 8:00 solo para la administración (nada a la redacción ni a los ayuntamientos); si la clave ha caducado o no es válida, lo dice con esas palabras');

  await payload.delete({ collection: 'festivals', id: fiesta.id, overrideAccess: true });
  void lena;
}
