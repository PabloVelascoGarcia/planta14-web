// Bloque «Pie de página, lemas y principios» de scripts/participacion-integration.mjs.
import { DEFAULT_MOTTOS } from '../cms/site-globals.ts';

export async function run(ctx) {
  const { payload, users, web, passed, assert, browser, signIn, page } = ctx;
  const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  // Texto de un lema (la frase lateral va en dos líneas, con <br/>).
  const motto = (html, place) => text(html.split(`data-motto="${place}">`)[1]?.split('</p>')[0] ?? '');
  const footerOf = html => html.split('data-site-footer')[1]?.split('</footer>')[0] ?? '';
  const as = cookie => ({ Cookie: cookie, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' });
  const adminCookie = await signIn(users.admin.email), editorCookie = await signIn(users.editor.email);
  const setGlobal = (slug, data, cookie = adminCookie) => fetch(`${web}/api/cms/globals/${slug}`, { method: 'POST', headers: as(cookie), body: JSON.stringify(data) });

  // Pie: cuatro columnas y su contenido; sin «Concejos» (ya están en la cabecera), «Redacción» ni «El Caudal, Asturias.».
  const home = await page(`${web}/`);
  const footer = footerOf(home);
  for (const col of ['planta14', 'participa', 'proyecto', 'boletin']) assert.ok(footer.includes(`data-footer-col="${col}"`), `column ${col}`);
  assert.ok(!footer.includes('data-footer-col="concejos"') && !footer.includes('>Concejos<') && !/href="\/(mieres|lena|aller|morcin|riosa|ribera-de-arriba)"/.test(footer), 'no «Concejos» column');
  for (const [label, href] of [['Cuéntanos algo', '/contacto'], ['Envía tu fiesta', '/fiestas/enviar'], ['Principios editoriales', '/principios'], ['Publicidad', '/publicidad'], ['Agenda', '/agenda'], ['Útil', '/util'], ['Contacto', '/contacto']]) assert.ok(footer.includes(`href="${href}"`) && footer.includes(`>${label}</a>`), `${label} → ${href}`);
  assert.ok(!footer.includes('data-footer-whatsapp') && !/>Redacción</.test(footer) && !footer.includes('El Caudal, Asturias.'), 'no WhatsApp without a link; no «Redacción» column');
  assert.ok(footer.includes('data-subscribe-form="pie"') && footer.includes('name="email"') && footer.includes('name="towns"') && footer.includes('name="topics"') && footer.includes('name="consent"') && footer.includes('href="/privacidad"'), 'full newsletter form');
  assert.ok(footer.includes('Planta 14, medio editado por ASSA') && footer.includes('href="/aviso-legal"'), 'bottom strip kept');

  // Lemas: valores iniciales (sin punto final) y cambios desde el CMS (solo administración).
  assert.deepEqual(['cabecera', 'lateral', 'pie'].map(p => motto(home, p)), DEFAULT_MOTTOS, 'initial mottos');
  assert.ok(home.includes('data-motto="lateral">Donde otros<br/>no llegan</p>'), 'side phrase in two lines, as before the editable mottos («Donde otros / no llegan»)');
  assert.ok(DEFAULT_MOTTOS.every(m => !m.endsWith('.')), 'same final punctuation (none)');
  assert.equal((await setGlobal('mottos', { lema2: 'Lema de prueba' }, editorCookie)).status, 403, 'journalists cannot change mottos');
  assert.equal((await fetch(`${web}/api/cms/globals/mottos`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lema2: 'x' }) })).status, 403, 'anonymous cannot');
  const changed = await setGlobal('mottos', { lema1: DEFAULT_MOTTOS[0], lema2: 'Lema de prueba', lema3: DEFAULT_MOTTOS[2], underMasthead: 'lema3', sideNote: 'lema1', footer: 'lema2' });
  assert.equal(changed.status, 200, await changed.clone().text());
  const after = await page(`${web}/agenda`);
  assert.deepEqual(['cabecera', 'lateral', 'pie'].map(p => motto(after, p)), [DEFAULT_MOTTOS[2], DEFAULT_MOTTOS[0], 'Lema de prueba'], 'each place shows the chosen motto');

  // WhatsApp: solo con un enlace válido de WhatsApp.
  assert.equal((await setGlobal('footer-settings', { whatsapp: 'https://example.org/grupo' })).status, 400, 'only WhatsApp links');
  assert.equal((await setGlobal('footer-settings', { whatsapp: 'https://whatsapp.com/channel/PRUEBA123' }, editorCookie)).status, 403);
  assert.equal((await setGlobal('footer-settings', { whatsapp: 'https://whatsapp.com/channel/PRUEBA123' })).status, 200);
  assert.ok(footerOf(await page(`${web}/`)).includes('href="https://whatsapp.com/channel/PRUEBA123"'), 'WhatsApp link in «Participa»');

  // /principios: el texto del 4/12, sin aviso de provisional. Si lo guardado es aún el texto provisional inicial (sin
  // tocar), se muestra el nuevo sin cambiar la base de datos; lo que haya cambiado la administración se respeta.
  const NEW = ['Cerca de la gente', 'Mirada positiva, sin esconder nada', 'Criterio propio', 'Todas las voces', 'Rigor y rectificación', 'Respeto'];
  const OLD = ['Independencia editorial', 'Información, opinión y publicidad, separadas', 'Contenido institucional identificado', 'Rectificaciones', 'Protección de las fuentes'];
  const checkNew = (html, label) => {
    assert.ok(!html.includes('data-principles-provisional') && !html.includes('Texto provisional pendiente de revisión.'), `${label}: no provisional notice`);
    assert.ok(html.includes('Planta 14 nace para contar las Cuencas desde dentro') && html.includes('no publicamos nada que busque solo hacer daño.'), `${label}: new text`);
    assert.deepEqual([...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map(m => m[1]).filter(h => NEW.includes(h) || OLD.includes(h)), NEW, `${label}: the six new principles, in order, none of the old ones`);
  };
  checkNew(await page(`${web}/principios`), 'initial');
  const legacy = { provisional: true, intro: 'Estos son los compromisos con los que trabaja la redacción de Planta 14.', sections: [
    { heading: 'Independencia editorial', body: 'Planta 14 decide qué publica con criterio periodístico propio. Ningún anunciante, institución ni ayuntamiento con espacio en la web decide sobre las informaciones de la redacción.' },
    { heading: 'Información, opinión y publicidad, separadas', body: 'Las noticias cuentan hechos comprobados. Las opiniones van firmadas y en la sección de Opinión. La publicidad se identifica siempre como tal y no se presenta como información.' },
    { heading: 'Contenido institucional identificado', body: 'Lo que publican los ayuntamientos en su espacio aparece siempre marcado como contenido del ayuntamiento, distinto de las informaciones de Planta 14. La redacción puede retirarlo indicando el motivo.' },
    { heading: 'Rectificaciones', body: 'Si publicamos un error, lo corregimos de forma visible e indicamos qué se ha cambiado. Puedes pedir una rectificación desde la página de contacto.' },
    { heading: 'Cartas de los lectores', body: 'Publicamos cartas de lectores identificados con nombre, apellidos y concejo. Comprobamos su identidad antes de publicarlas y no publicamos su DNI ni su teléfono.' },
    { heading: 'Protección de las fuentes', body: 'Protegemos la identidad de quienes nos dan información con la condición de no ser citados.' },
  ] };
  // Como en pruebas: el texto provisional guardado tal cual en la base de datos (sin hooks).
  const stored = await payload.db.findGlobal({ slug: 'principles', req: {} }).catch(() => null);
  legacy.sections = legacy.sections.map((section, i) => ({ id: `legado${i}${Date.now().toString(16)}`, ...section }));
  if (stored?.id) await payload.db.updateGlobal({ slug: 'principles', data: legacy, req: {} }); else await payload.db.createGlobal({ slug: 'principles', data: legacy, req: {} });
  await ctx.revalidate();
  checkNew(await page(`${web}/principios`), 'old provisional text still stored');
  const inCms = await payload.findGlobal({ slug: 'principles', overrideAccess: true });
  assert.ok(inCms.provisional === false && inCms.sections[0].heading === 'Cerca de la gente', 'the CMS also shows the new text (saving stores it)');
  assert.equal((await setGlobal('principles', { provisional: false }, editorCookie)).status, 403);
  assert.equal((await setGlobal('principles', { provisional: true, intro: 'Entradilla revisada.', sections: inCms.sections })).status, 200);
  const revised = await page(`${web}/principios`);
  assert.ok(revised.includes('data-principles-provisional') && revised.includes('Entradilla revisada.') && revised.includes('<h2>Rigor y rectificación</h2>'), 'edited by the administration: respected (notice back on)');
  assert.equal((await setGlobal('principles', { provisional: false, intro: inCms.intro, sections: inCms.sections })).status, 200);
  checkNew(await page(`${web}/principios`), 'saved from the CMS');
  // El sitemap solo se publica con SITE_INDEXABLE=true (aquí no): se comprueba que la ruta está en su lista.
  assert.ok((await import('node:fs')).readFileSync('app/(frontend)/sitemap.ts', 'utf8').includes('"/principios"'), 'in the sitemap routes');
  passed('mottos editable in the CMS (administration only): three initial mottos without final full stop, each placed under the masthead, as the side phrase or in the footer; WhatsApp link only when set (WhatsApp links only); /principios with the new text (six principles, no provisional notice), also when the old provisional text is still stored, editable by the administration only, linked in the footer');

  // Maquetación: 4 columnas en escritorio, 2 en tableta, apiladas en móvil; zonas táctiles de 44 px; contraste AA.
  const layout = async (width, height) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 500, isMobile: width < 500 });
    const tab = await context.newPage();
    await tab.goto(`${web}/`, { waitUntil: 'networkidle' });
    const result = await tab.evaluate(() => {
      const box = sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top + window.scrollY), w: Math.round(r.width) }; };
      const cols = ['planta14', 'proyecto', 'participa', 'boletin'].map(c => box(`[data-footer-col="${c}"]`));
      const footer = document.querySelector('[data-site-footer]');
      const small = [];
      // Separación entre enlaces seguidos de una lista del pie (de un enlace al siguiente).
      const steps = [...footer.querySelectorAll('.footer-list')].flatMap(list => { const tops = [...list.querySelectorAll('a')].map(a => a.getBoundingClientRect().top); return tops.slice(1).map((t, i) => Math.round(t - tops[i])); });
      const tagline = document.querySelector('[data-motto="cabecera"]'), note = document.querySelector('[data-motto="lateral"]');
      const header = { taglinePx: parseFloat(getComputedStyle(tagline).fontSize), noteStyle: [getComputedStyle(note).fontStyle, getComputedStyle(note).fontSize, getComputedStyle(note).display], headerOverflow: document.scrollingElement.scrollWidth > window.innerWidth + 1 || [...document.querySelectorAll('header *')].some(e => {
        // Lo que queda dentro de una franja con desplazamiento propio (concejos en el móvil) no desborda la página.
        for (let p = e.parentElement; p && p.tagName !== 'HEADER'; p = p.parentElement) if (['auto', 'scroll', 'hidden'].includes(getComputedStyle(p).overflowX)) return false;
        return e.getBoundingClientRect().right > window.innerWidth + 1;
      }) };
      for (const e of footer.querySelectorAll('a, button, summary, input, select')) {
        const s = getComputedStyle(e); const r0 = e.getBoundingClientRect();
        if (s.visibility === 'hidden' || s.display === 'none' || !r0.width || e.closest('[aria-hidden="true"]')) continue;
        const target = /^(checkbox|radio)$/.test(e.getAttribute('type') || '') && e.closest('label') ? e.closest('label') : e;
        const r = target.getBoundingClientRect();
        if (r.height < 44 || (r.width < 44 && getComputedStyle(e).display !== 'inline')) small.push(`${(e.textContent || e.getAttribute('name') || '').trim().slice(0, 25)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      // Contraste de los títulos de columna (color con transparencia mezclado sobre el fondo del pie).
      const parse = c => c.match(/[\d.]+/g).map(Number);
      const bg = parse(getComputedStyle(footer).backgroundColor);
      const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ratios = [...footer.querySelectorAll('#pie-participa, #pie-proyecto, [data-footer-newsletter] > p')].map(h => {
        const [r, g, b, a = 1] = parse(getComputedStyle(h).color);
        const mix = [r, g, b].map((v, i) => v * a + bg[i] * (1 - a));
        const [l1, l2] = [lum(mix), lum(bg)].sort((x, y) => y - x);
        return (l1 + 0.05) / (l2 + 0.05);
      });
      return { cols, small, ratios, steps, header, overflow: document.scrollingElement.scrollWidth > window.innerWidth + 1 };
    });
    await context.close();
    return result;
  };
  const desktop = await layout(1440, 900), tablet = await layout(820, 1180), mobile = await layout(390, 844);
  const sameRow = (a, b) => Math.abs(a.y - b.y) < 4;
  // Ordenador: Planta 14 y el lema en una fila; debajo, Proyecto, Participa y Boletín en la misma fila (alineadas arriba).
  const [top, proyecto, participa, boletin] = desktop.cols;
  assert.ok(proyecto.y > top.y && sameRow(proyecto, participa) && sameRow(participa, boletin) && proyecto.x < participa.x && participa.x < boletin.x, `desktop: Planta 14 on top, then three columns ${JSON.stringify(desktop.cols)}`);
  // Tableta: Proyecto y Participa juntas; el boletín debajo.
  assert.ok(sameRow(tablet.cols[1], tablet.cols[2]) && tablet.cols[3].y > tablet.cols[1].y && tablet.cols[1].y > tablet.cols[0].y, `tablet: two columns ${JSON.stringify(tablet.cols)}`);
  assert.ok(mobile.cols.every((c, i) => i === 0 || c.y > mobile.cols[i - 1].y) && new Set(mobile.cols.map(c => c.x)).size === 1, `mobile: stacked ${JSON.stringify(mobile.cols)}`);
  assert.deepEqual(mobile.small, [], 'mobile: touch targets of at least 44 px');
  assert.deepEqual(tablet.small, [], 'tablet: touch targets of at least 44 px');
  // Ordenador: lista compacta (sin la zona de 44 px); tableta y móvil, 44 px de un enlace a otro como mínimo.
  assert.ok(desktop.steps.length && Math.max(...desktop.steps) < 36, `desktop: compact footer lists (${desktop.steps})`);
  assert.ok(Math.min(...tablet.steps) >= 44 && Math.min(...mobile.steps) >= 44, `tablet and mobile: 44 px per link (${tablet.steps} / ${mobile.steps})`);
  // Cabecera: «Una voz para las Cuencas» a 12 px como mínimo; la frase lateral, como antes (cursiva, 16 px; oculta en móvil).
  for (const [name, m] of [['desktop', desktop], ['tablet', tablet], ['mobile', mobile]]) assert.ok(m.header.taglinePx >= 12 && !m.header.headerOverflow, `${name}: tagline at ${m.header.taglinePx} px, header fits`);
  assert.deepEqual(desktop.header.noteStyle, ['italic', '16px', 'block'], 'side phrase: italic, 16 px');
  assert.equal(mobile.header.noteStyle[2], 'none', 'side phrase hidden on mobile, as before');
  assert.ok(!desktop.overflow && !tablet.overflow && !mobile.overflow, 'no horizontal overflow');
  const minRatio = Math.min(...desktop.ratios);
  assert.ok(desktop.ratios.length === 3 && minRatio >= 4.5, `column headings contrast AA: ${desktop.ratios.map(r => r.toFixed(1))}`);
  console.log(`MEDIDA: contraste de los títulos de columna del pie: ${minRatio.toFixed(1)}:1 (mínimo AA para texto pequeño: 4,5:1)`);
  passed('footer: four columns on desktop (Planta 14 and motto; Participa; Proyecto; Boletín), no «Concejos» (already in the header); compact lists on desktop, 44 px touch targets on tablet and mobile; two columns on tablet, stacked on mobile, no overflow; column headings with AA contrast. Header: tagline at 12 px or more, side phrase as before (italic 16 px, two lines)');

  // Se deja todo como estaba para los bloques siguientes.
  await setGlobal('mottos', { lema1: DEFAULT_MOTTOS[0], lema2: DEFAULT_MOTTOS[1], lema3: DEFAULT_MOTTOS[2], underMasthead: 'lema1', sideNote: 'lema2', footer: 'lema3' });
  await setGlobal('footer-settings', { whatsapp: null });
  await setGlobal('principles', { provisional: true, intro: 'Estos son los compromisos con los que trabaja la redacción de Planta 14.' });
  void text;
}
