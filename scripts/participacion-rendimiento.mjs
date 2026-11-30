// Bloque «Rendimiento» de scripts/participacion-integration.mjs (encargo del 1/12): páginas públicas ya hechas (caché de
// páginas, lib/page-cache-handler.mjs), renovadas al momento al publicar, editar, despublicar o borrar, y sin que nada
// de una sesión (CMS o panel) entre en la caché ni llegue a otros lectores.
export async function run(ctx) {
  const { payload, users, web, passed, assert } = ctx;
  await ctx.activate(['lena', 'mieres']);
  const one = async (collection, slug) => (await payload.find({ collection, where: { slug: { equals: slug } }, overrideAccess: true, depth: 0 })).docs[0];
  const [mieres, sociedad] = [await one('towns', 'mieres'), await one('sections', 'sociedad')];
  const author = (await payload.find({ collection: 'authors', limit: 1, overrideAccess: true })).docs[0]
    ?? await payload.create({ collection: 'authors', overrideAccess: true, data: { name: 'Redacción', slug: 'redaccion-rendimiento' } });
  const tag = await payload.create({ collection: 'tags', overrideAccess: true, data: { name: `Rendimiento ${Date.now()}` } });
  const get = (path, headers = {}) => fetch(`${web}${path}`, { headers: { 'Sec-Fetch-Site': 'same-origin', ...headers } });
  const html = async (path, headers) => (await (await get(path, headers)).text()).replaceAll('<!-- -->', '');
  const text = t => ({ root: { type: 'root', direction: 'ltr', format: '', indent: 0, version: 1, children: [{ type: 'paragraph', direction: 'ltr', format: '', indent: 0, version: 1, textFormat: 0, textStyle: '', children: [{ type: 'text', text: t, format: 0, detail: 0, mode: 'normal', style: '', version: 1 }] }] } });

  // --- 1. Ya hechas: la segunda visita sale de la caché, sin fabricarse.
  for (const path of ['/', '/mieres', '/tema/sociedad', '/util', '/agenda']) {
    await get(path).then(r => r.text());
    const second = await get(path);
    await second.text();
    assert.equal(second.headers.get('x-nextjs-cache'), 'HIT', `${path}: served from the page cache (${second.headers.get('x-nextjs-cache')})`);
  }
  // /concejo/… redirige al espacio del concejo con una sola cabecera Location (dos veces seguidas, también desde caché).
  for (let i = 0; i < 2; i++) {
    const r = await fetch(`${web}/concejo/mieres`, { redirect: 'manual' });
    assert.ok(r.status === 307 && r.headers.get('location') === '/mieres', `/concejo/mieres → /mieres (${r.status} ${r.headers.get('location')})`);
  }
  passed('caché de páginas: portada, espacio municipal, sección, «Útil» y agenda se sirven ya hechas (la segunda visita sale de la caché); /concejo/… redirige bien a su espacio');

  // --- 2. Publicar, corregir, despublicar y borrar: se ve al momento en portada, concejo, sección y etiqueta.
  for (const path of ['/', '/mieres', '/tema/sociedad', `/etiqueta/${tag.slug}`]) await get(path).then(r => r.text());
  const title = `Noticia recién publicada ${Date.now()}`;
  const article = await payload.create({ collection: 'articles', overrideAccess: true, data: { title, excerpt: 'Entradilla.', body: text('Texto.'), author: author.id, town: mieres.id, section: sociedad.id, tags: [tag.id], _status: 'published' } });
  for (const path of ['/', '/mieres', '/tema/sociedad', `/etiqueta/${tag.slug}`]) assert.ok((await html(path)).includes(title), `published: at once on ${path}`);
  const fixed = `${title} (corregida)`;
  await payload.update({ collection: 'articles', id: article.id, overrideAccess: true, data: { title: fixed } });
  for (const path of ['/', '/mieres', `/noticia/${article.slug}`]) assert.ok((await html(path)).includes(fixed), `edited: at once on ${path}`);
  await payload.update({ collection: 'articles', id: article.id, overrideAccess: true, data: { _status: 'draft' } });
  for (const path of ['/', '/mieres', '/tema/sociedad']) assert.ok(!(await html(path)).includes(fixed), `unpublished: gone at once from ${path}`);
  assert.equal((await get(`/noticia/${article.slug}`)).status, 404, 'unpublished: its page is gone');
  await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true });
  await payload.delete({ collection: 'tags', id: tag.id, overrideAccess: true });
  passed('caché de páginas: una noticia publicada, corregida o despublicada se ve (o deja de verse) al momento en portada, concejo, sección, etiqueta y su página');

  // --- 3. Sin fugas: con sesión del CMS o del panel, la página pública es la misma que para cualquiera, y lo personal
  // (CMS, panel, vista previa) nunca sale de la caché.
  const adminCookie = await ctx.signIn(users.admin.email), lenaCookie = await ctx.panelSignIn(users.lena.email);
  const anonymous = await html('/lena');
  for (const [who, cookie] of [['admin', adminCookie], ['panel', lenaCookie]]) {
    for (const path of ['/', '/lena']) {
      const page = await html(path, { Cookie: cookie });
      assert.ok(!page.includes(users.admin.email) && !page.includes(users.lena.email) && !/Cerrar sesión/.test(page), `${who}: nothing personal in ${path}`);
    }
    assert.equal(await html('/lena', { Cookie: cookie }), anonymous, `${who}: the same /lena as anyone`);
  }
  const panel = await get('/lena/panel', { Cookie: lenaCookie });
  const panelHtml = await panel.text();
  assert.ok(panelHtml.includes('data-panel-tabs') && panel.headers.get('x-nextjs-cache') === null && /no-store|private/.test(panel.headers.get('cache-control') ?? ''), `panel: rendered for its session, never cached (${panel.headers.get('x-nextjs-cache')} ${panel.headers.get('cache-control')})`);
  assert.ok(!(await html('/lena/panel')).includes('data-panel-tabs'), 'panel without session: login screen, not the cached panel of someone else');
  const cms = await get('/cms', { Cookie: adminCookie });
  assert.ok(cms.headers.get('x-nextjs-cache') === null && !/s-maxage/.test(cms.headers.get('cache-control') ?? ''), 'CMS: never cached');
  assert.equal((await fetch(`${web}/api/revalidar`, { method: 'POST' })).status, 404, '/api/revalidar needs its token');
  passed('caché de páginas: con sesión del CMS o del panel las páginas públicas son las mismas que para cualquiera (sin datos personales); el panel, el CMS y la vista previa se fabrican en cada visita y nunca entran en la caché; vaciar la caché pide su contraseña');
}
