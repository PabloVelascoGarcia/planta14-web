// Bloque «Magazine y vídeo o audio» de scripts/participacion-integration.mjs (encargo del 4/12): bloque «Vídeo o audio»
// en el texto (nada de terceros hasta que se pulsa; YouTube sin cookies; adaptado al móvil) y magazine oculto por
// defecto («Magazine activo»): 404 al público, fuera de menús, portada, buscador, sitemap y API; vista previa para la
// redacción; activado, con su aspecto de revista, en la caché de páginas y renovado al publicar.
import path from 'node:path';

const THIRD = /youtube|youtu\.be|ytimg|googlevideo|vimeo|vimeocdn|ivoox|spotify|scdn\.co/i;

export async function run(ctx) {
  const { payload, users, password, web, origin, passed, assert, browser, sharp, directory } = ctx;
  const manual = process.env.MANUAL_REDACCION;
  await ctx.activate(['lena', 'mieres']);
  const editor = { user: users.editor, overrideAccess: false };
  const one = async (collection, slug) => (await payload.find({ collection, where: { slug: { equals: slug } }, overrideAccess: true, depth: 0 })).docs[0];
  const [mieres, sociedad] = [await one('towns', 'mieres'), await one('sections', 'sociedad')];
  const author = (await payload.find({ collection: 'authors', limit: 1, overrideAccess: true })).docs[0]
    ?? await payload.create({ collection: 'authors', overrideAccess: true, data: { name: 'Redacción', slug: 'redaccion-magazine' } });
  const text = t => ({ type: 'paragraph', direction: 'ltr', format: '', indent: 0, version: 1, textFormat: 0, textStyle: '', children: [{ type: 'text', text: t, format: 0, detail: 0, mode: 'normal', style: '', version: 1 }] });
  const block = fields => ({ type: 'block', version: 2, format: '', fields: { id: Math.random().toString(16).slice(2, 26), blockName: '', ...fields } });
  const body = (...children) => ({ root: { type: 'root', direction: 'ltr', format: '', indent: 0, version: 1, children } });
  // Como un navegador en la misma web (Payload solo acepta la cookie de sesión así).
  const get = (p, headers = {}) => fetch(`${web}${p}`, { headers: { 'Sec-Fetch-Site': 'same-origin', ...headers } });
  const html = async (p, headers) => (await (await get(p, headers)).text()).replaceAll('<!-- -->', '');
  let n = 0;
  const image = async (width, height, data = {}) => {
    const file = path.join(directory, `magazine-${++n}.jpg`);
    // Para las capturas del manual, un valle con niebla dibujado (nunca fotos de terceros); si no, colores lisos.
    if (manual) await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${['#8a9aa8', '#c9a27a', '#9fb3a6'][n % 3]}"/><stop offset="1" stop-color="#e8e2d6"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/><path d="M0 ${height * 0.55} L ${width * 0.3} ${height * 0.32} L ${width * 0.55} ${height * 0.5} L ${width * 0.8} ${height * 0.28} L ${width} ${height * 0.45} V ${height} H 0 Z" fill="#4c5a52"/><rect y="${height * 0.5}" width="100%" height="${height * 0.08}" fill="#ffffff" opacity=".35"/><path d="M0 ${height * 0.75} Q ${width * 0.5} ${height * 0.6} ${width} ${height * 0.78} V ${height} H 0 Z" fill="#2c3630"/><rect x="${width * 0.62}" y="${height * 0.42}" width="${width * 0.012}" height="${height * 0.22}" fill="#3a2a22"/><rect x="${width * 0.6}" y="${height * 0.4}" width="${width * 0.05}" height="${height * 0.025}" fill="#3a2a22"/></svg>`)).jpeg({ quality: 85 }).toFile(file);
    else await sharp({ create: { width, height, channels: 3, background: ['#3a4a5a', '#6a5a3a', '#2f5d50'][n % 3] } }).jpeg().toFile(file);
    return payload.create({ collection: 'media', ...editor, filePath: file, data: { alt: `Foto del magazine ${n}`, credit: `Autoría ${n}`, rightsHolder: 'Planta 14', rightsType: 'propia', rightsConfirm: true, ...data } });
  };

  // Capturas del manual de la redacción (MANUAL_REDACCION=<carpeta>): CMS con la sesión de la redacción.
  const cmsShot = async (file, url, prepare) => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, locale: 'es-ES' });
    const tab = await context.newPage();
    await tab.goto(`${origin}/cms/login`, { waitUntil: 'load' });
    await tab.locator('input[name="email"]').fill(users.editor.email);
    await tab.locator('input[name="password"]').fill(password);
    await tab.locator('button[type="submit"]').click();
    await tab.waitForURL(u => !u.pathname.includes('/login'), { timeout: 30000 });
    await tab.goto(`${origin}${url}`, { waitUntil: 'load' });
    await tab.waitForTimeout(1500);
    await prepare?.(tab);
    await tab.screenshot({ path: path.join(manual, file) });
    await context.close();
  };

  // --- 1. «Vídeo o audio»: el CMS solo admite enlaces de las cuatro plataformas.
  const embeds = [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s', 'Entrevista completa en vídeo', 'youtube'],
    ['https://vimeo.com/76979871', 'El pregón, en Vimeo', 'vimeo'],
    ['https://www.ivoox.com/entrevista-larga-audios-mp3_rf_123456789_1.html', 'La entrevista, en podcast', 'ivoox'],
    ['https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk', 'Episodio en Spotify', 'spotify'],
  ];
  const articleData = extra => ({ title: `Noticia con vídeo y audio ${Date.now()}`, excerpt: 'Con una entrevista larga en podcast.', author: author.id, town: mieres.id, section: sociedad.id, _status: 'published', ...extra });
  await assert.rejects(payload.create({ collection: 'articles', ...editor, data: articleData({ body: body(text('Texto.'), block({ blockType: 'video-audio', url: 'https://example.org/video', title: 'Otro sitio' })) }) }),
    e => /YouTube, Vimeo, iVoox/.test(`${e.message} ${JSON.stringify(e.data ?? {})}`), 'only YouTube, Vimeo, iVoox and Spotify links');
  await assert.rejects(payload.create({ collection: 'articles', ...editor, data: articleData({ body: body(text('Texto.'), block({ blockType: 'video-audio', url: 'https://www.ivoox.com/podcast-planta-14_sq_f1123456_1.html', title: 'Programa' })) }) }),
    e => /iVoox \(de un episodio\)/.test(`${e.message} ${JSON.stringify(e.data ?? {})}`), 'iVoox: an episode link');
  const article = await payload.create({ collection: 'articles', ...editor, data: articleData({ body: body(text('Antes de la entrevista.'), ...embeds.map(([url, title]) => block({ blockType: 'video-audio', url, title, caption: 'Duración: 58 minutos.' })), text('Después.')) }) });
  const field = payload.collections.articles.config.fields.flatMap(f => f.tabs?.flatMap(t => t.fields) ?? [f]).find(f => f.name === 'body');
  assert.ok(field.admin.description.includes('«Vídeo o audio»'), 'the body help mentions «Vídeo o audio»');

  // En la página: nada de terceros (ni reproductor, ni miniatura, ni iframe) hasta pulsar.
  const articleHtml = await html(`/noticia/${article.slug}`);
  assert.equal((articleHtml.match(/data-media-embed="/g) ?? []).length, 4, 'four embeds');
  assert.ok(!/<iframe/i.test(articleHtml) && !/(src|srcset|href)="https:\/\/[^"]*(ytimg|youtube-nocookie|player\.vimeo|open\.spotify\.com\/embed|player_ej)/.test(articleHtml), 'no third-party player or thumbnail in the HTML');
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  if (manual) {
    await cmsShot('08-video-audio-cms.png', `/cms/collections/articles/${article.id}`, async t => { await t.locator('[data-lexical-editor] .lexical-block, .lexical-block').first().scrollIntoViewIfNeeded().catch(() => {}); await t.waitForTimeout(500); });
  }
  const thirdParty = [];
  await context.route(THIRD, route => { thirdParty.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>reproductor</title>' }); });
  const tab = await context.newPage();
  await tab.goto(`${web}/noticia/${article.slug}`, { waitUntil: 'networkidle' });
  for (const box of await tab.locator('[data-media-embed]').all()) await box.scrollIntoViewIfNeeded();
  await tab.waitForTimeout(500);
  assert.deepEqual(thirdParty, [], `nothing from YouTube, Vimeo, iVoox or Spotify before pressing: ${thirdParty.join(' ')}`);
  assert.equal(await tab.locator('iframe').count(), 0, 'no iframe before pressing');
  const youtube = tab.locator('[data-media-embed="youtube"]');
  if (manual) { await youtube.scrollIntoViewIfNeeded(); await tab.evaluate(() => window.scrollBy(0, -120)); await tab.screenshot({ path: path.join(manual, '22-video-audio-movil.png') }); }
  const fit = await youtube.evaluate(el => { const r = el.querySelector('.media-embed-frame').getBoundingClientRect(); return { w: r.width, h: r.height, page: document.documentElement.scrollWidth, vw: innerWidth }; });
  assert.ok(fit.w <= fit.vw && fit.page <= fit.vw && Math.abs(fit.w / fit.h - 16 / 9) < 0.05, `mobile: fits the screen at 16:9 (${JSON.stringify(fit)})`);
  assert.ok((await youtube.textContent()).includes('Entrevista completa en vídeo') && (await youtube.textContent()).includes('Abrir en YouTube'), 'title and «Abrir en YouTube» before pressing');
  await youtube.locator('[data-media-embed-play]').click();
  const frame = await youtube.locator('iframe').getAttribute('src');
  assert.ok(frame.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?') && frame.includes('autoplay=1') && frame.includes('start=65'), `YouTube without cookies, plays at once, from the given time: ${frame}`);
  await tab.waitForTimeout(500);
  assert.ok(thirdParty.length && thirdParty.every(u => u.startsWith('https://www.youtube-nocookie.com/')), `only YouTube (no-cookie) after pressing it: ${thirdParty.join(' ')}`);
  const sources = {};
  for (const [, , platform] of embeds.slice(1)) {
    await tab.locator(`[data-media-embed="${platform}"] [data-media-embed-play]`).click();
    sources[platform] = await tab.locator(`[data-media-embed="${platform}"] iframe`).getAttribute('src');
  }
  assert.ok(sources.vimeo.startsWith('https://player.vimeo.com/video/76979871?') && sources.vimeo.includes('dnt=1'), `Vimeo: ${sources.vimeo}`);
  assert.ok(sources.ivoox.startsWith('https://www.ivoox.com/player_ej_123456789_'), `iVoox: ${sources.ivoox}`);
  assert.equal(sources.spotify, 'https://open.spotify.com/embed/episode/4rOoJ6Egrf8K2IrywzwOMk', 'Spotify');
  const audio = await tab.locator('[data-media-embed="spotify"] .media-embed-frame').boundingBox();
  assert.ok(audio.width <= 390 && audio.height >= 150, `audio: fits the mobile screen (${JSON.stringify(audio)})`);
  await context.close();
  await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true });
  passed('«Vídeo o audio» in the article text: YouTube, Vimeo, iVoox (episode) and Spotify links only; nothing from those platforms (player, thumbnail, cookies) until the reader presses; YouTube without cookies (youtube-nocookie.com), from the given time; fits the mobile screen (16:9 video, audio player)');

  // --- 2. Magazine desactivado (por defecto): no existe para el público. (Con alguna noticia, para que haya portada.)
  const news = await payload.create({ collection: 'articles', ...editor, data: articleData({ title: 'Noticia de portada para el magazine', body: body(text('Texto.')) }) });
  const settings = await payload.findGlobal({ slug: 'magazine-settings', overrideAccess: true });
  assert.equal(settings.active, false, '«Magazine activo» off by default');
  const [cover, inline] = [await image(2400, 1400), await image(1600, 1000)];
  const interview = await payload.create({ collection: 'magazine', ...editor, data: {
    title: 'Volver al valle para quedarse', kind: 'entrevista', excerpt: 'Una conversación larga con quien decidió quedarse.', author: author.id, image: cover.id, imageCaption: 'En la plaza del pueblo.', _status: 'published',
    body: body(text('Llegó un martes de noviembre, con la niebla pegada a los tejados.'), block({ blockType: 'imagen', image: inline.id, caption: 'El valle, desde el puerto.' }),
      block({ blockType: 'video-audio', url: 'https://www.ivoox.com/entrevista-audios-mp3_rf_987654321_1.html', title: 'La entrevista completa, en podcast' }), text('Y se quedó.')) } });
  const report = await payload.create({ collection: 'magazine', ...editor, data: { title: 'La última mina abierta', kind: 'reportaje', excerpt: 'Un reportaje sobre el pozo.', author: author.id, image: (await image(1800, 1200)).id, _status: 'published', body: body(text('Bajamos al pozo.')) } });
  await payload.create({ collection: 'magazine', ...editor, data: { title: 'Columna en borrador', kind: 'columna', excerpt: 'Borrador.', author: author.id, _status: 'draft', body: body(text('Sin publicar.')) } });
  assert.ok(interview.slug === 'volver-al-valle-para-quedarse' && interview.publishedAt, 'slug and date set on publishing');
  if (manual) await cmsShot('23-magazine-cms.png', `/cms/collections/magazine/${interview.id}`);
  assert.equal((await payload.findByID({ collection: 'media', id: cover.id, overrideAccess: true })).publishedUses, 0, 'off: its photos are not made public');
  for (const p of ['/magazine', `/magazine/${interview.slug}`, `/magazine/${report.slug}`]) {
    assert.equal((await get(p)).status, 404, `off: ${p} is 404`);
    assert.equal((await get(p)).status, 404, `off: ${p} is 404 (also from the cache)`);
  }
  const home = await html('/');
  assert.ok(!home.includes('data-block="magazine"') && !home.includes('data-nav-magazine') && !home.includes('/magazine'), 'off: not in the menu nor on the front page');
  assert.ok(!(await html('/buscar?q=valle')).includes('Volver al valle'), 'off: not in the search');
  const api = await (await get('/api/cms/magazine')).json().catch(() => ({}));
  assert.ok(!JSON.stringify(api).includes('Volver al valle'), 'off: not readable through the API');
  // La redacción y la administración lo ven en vista previa (con el magazine desactivado y con borradores).
  const adminCookie = await ctx.signIn(users.admin.email), editorCookie = await ctx.signIn(users.editor.email);
  const preview = await html(`/vista-previa/magazine/${interview.id}`, { Cookie: adminCookie });
  assert.ok(preview.includes('data-preview="on"') && preview.includes('Volver al valle para quedarse') && preview.includes('El magazine está desactivado'), `administration: preview of a piece: ${preview.slice(0, 300)} … ${preview.match(/<p class="mz-preview[^]*?<\/p>/)?.[0] ?? 'sin aviso'}`);
  const previewHome = await html('/vista-previa/magazine', { Cookie: editorCookie });
  assert.ok(previewHome.includes('Columna en borrador') && previewHome.includes('La última mina abierta'), 'newsroom: preview of the magazine front page, with drafts');
  assert.equal((await get(`/vista-previa/magazine/${interview.id}`)).status, 404, 'no preview without a session');
  assert.equal((await get('/vista-previa/magazine')).status, 404, 'no front-page preview without a session');
  passed('magazine off by default: /magazine and its pieces are 404 to the public (also from the cache), not in the menu, front page, search or API, and its photos are not made public; the newsroom and the administration see it with «Vista previa» (pieces and front page, drafts included)');

  // --- 3. Activado: aspecto de revista, en menú, portada y buscador; en la caché; se renueva al publicar.
  assert.equal((await payload.updateGlobal({ slug: 'magazine-settings', ...editor, data: { active: true } }).then(() => 200, e => e.status ?? 500)), 403, 'only the administration turns it on');
  await payload.updateGlobal({ slug: 'magazine-settings', user: users.admin, overrideAccess: false, data: { active: true, name: 'Planta 14 Magazine', tagline: 'Historias para leer con calma' } });
  assert.ok((await payload.findByID({ collection: 'media', id: cover.id, overrideAccess: true })).publishedUses > 0, 'on: its photos are made public');
  const magazineHome = await html('/magazine');
  assert.ok(magazineHome.includes('data-magazine="home"') && magazineHome.includes('Planta 14 Magazine') && magazineHome.includes('Historias para leer con calma'), 'on: its front page with the editable name');
  assert.ok(magazineHome.indexOf('La última mina abierta') < magazineHome.indexOf('Volver al valle para quedarse') && !magazineHome.includes('Columna en borrador'), 'latest first, no drafts');
  assert.equal((await get('/magazine')).headers.get('x-nextjs-cache'), 'HIT', 'in the page cache');
  const front = await html('/');
  assert.ok(front.includes('data-nav-magazine') && front.includes('data-block="magazine"') && front.includes('Planta 14 Magazine'), `on: menu link and front-page block (${['data-nav-magazine', 'data-block="magazine"', 'Planta 14 Magazine'].map(x => front.includes(x))})`);
  assert.ok((await html('/buscar?q=valle')).includes('Volver al valle'), 'on: in the search');
  const pieceHtml = await html(`/magazine/${interview.slug}`);
  assert.ok(pieceHtml.includes('data-magazine="piece"') && pieceHtml.includes('Entrevista') && pieceHtml.includes('La entrevista completa, en podcast') && pieceHtml.includes('El valle, desde el puerto.'), 'a piece: kind, body image and the audio block');
  // Aspecto: fondo carbón, tipografía grande, foto a todo el ancho, sin la cabecera del periódico; en el móvil, sin desbordar.
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const view = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 500, hasTouch: width < 500 });
    const blocked = [];
    await view.route(THIRD, route => { blocked.push(route.request().url()); return route.abort(); });
    const t = await view.newPage();
    await t.goto(`${web}/magazine/${interview.slug}`, { waitUntil: 'networkidle' });
    const look = await t.evaluate(() => {
      const css = el => getComputedStyle(el);
      const photo = document.querySelector('.mz-wide-photo').getBoundingClientRect();
      return { bg: css(document.querySelector('.magazine')).backgroundColor, color: css(document.querySelector('.magazine')).color, h1: parseFloat(css(document.querySelector('.mz-piece-head h1')).fontSize),
        body: parseFloat(css(document.querySelector('[data-magazine-body]')).fontSize), measure: document.querySelector('[data-magazine-body]').getBoundingClientRect().width,
        photo: photo.width, vw: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth, siteHeader: getComputedStyle(document.querySelector('body > header')).display };
    });
    assert.equal(look.bg, 'rgb(20, 20, 19)', `${width}: charcoal background`);
    assert.ok(look.h1 >= (width < 500 ? 40 : 80) && look.body >= 19 && look.measure <= 700, `${width}: big type, comfortable reading (${JSON.stringify(look)})`);
    assert.ok(look.photo >= look.vw - 1 && look.scroll <= look.vw && look.siteHeader === 'none', `${width}: full-width photo, no horizontal scroll, its own masthead (${JSON.stringify(look)})`);
    assert.deepEqual(blocked, [], 'nothing from third parties');
    if (manual && width > 500) {
      await t.screenshot({ path: path.join(manual, '24-magazine-pieza.png') });
      await t.goto(`${web}/magazine`, { waitUntil: 'networkidle' });
      await t.screenshot({ path: path.join(manual, '25-magazine-portada.png') });
    }
    await view.close();
  }
  // Publicar o corregir se ve al momento (la caché se vacía como con las noticias).
  await payload.update({ collection: 'magazine', id: report.id, ...editor, data: { title: 'La última mina abierta (corregido)' } });
  assert.ok((await html('/magazine')).includes('La última mina abierta (corregido)') && (await html(`/magazine/${report.slug}`)).includes('(corregido)'), 'edited: at once');
  await payload.update({ collection: 'magazine', id: report.id, ...editor, data: { _status: 'draft' } });
  assert.equal((await get(`/magazine/${report.slug}`)).status, 404, 'unpublished: gone at once');
  passed('magazine on («Magazine activo», administration only): /magazine with its editable name and the latest pieces, each piece with a charcoal background, big type, full-width photo and comfortable reading column (desktop and mobile, its own masthead); menu link, front-page block and search; served from the page cache and refreshed at once when edited or unpublished');

  // --- 4. Sitemap: solo con el magazine activo (el sitemap solo se publica con SITE_INDEXABLE=true).
  await ctx.stop(); await ctx.start({ SITE_INDEXABLE: 'true' });
  const sitemapOn = await (await get('/sitemap.xml')).text();
  assert.ok(sitemapOn.includes('/magazine</loc>') && sitemapOn.includes(`/magazine/${interview.slug}</loc>`) && !sitemapOn.includes(`/magazine/${report.slug}<`), 'on: in the sitemap (published pieces only)');
  await payload.updateGlobal({ slug: 'magazine-settings', user: users.admin, overrideAccess: false, data: { active: false } });
  const sitemapOff = await (await get('/sitemap.xml')).text();
  assert.ok(sitemapOff.includes('/principios</loc>') && !sitemapOff.includes('/magazine'), 'off: not in the sitemap');
  await ctx.stop(); await ctx.start();
  assert.equal((await get(`/magazine/${interview.slug}`)).status, 404, 'off again: 404 at once');
  assert.equal((await payload.findByID({ collection: 'media', id: cover.id, overrideAccess: true })).publishedUses, 0, 'off again: its photos stop being public');
  assert.ok(!(await html('/')).includes('data-nav-magazine'), 'off again: out of the menu');
  await payload.delete({ collection: 'articles', id: news.id, overrideAccess: true });
  for (const piece of (await payload.find({ collection: 'magazine', overrideAccess: true, pagination: false, draft: true })).docs) await payload.delete({ collection: 'magazine', id: piece.id, overrideAccess: true });
  passed('magazine sitemap: /magazine and its published pieces only while «Magazine activo» is on; turned off again, 404 at once, out of the menu and its photos no longer public');
}
