// Configuración por dominio (paso a planta14.com, docs/PASO-A-PLANTA14.md): la misma versión sirve pruebas (noindex,
// direcciones de pruebas) o producción (indexable, direcciones de https://planta14.com) según el entorno.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load = async file => import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64'));
const { configuredSiteUrl, isIndexable, robotsHeader } = await load('lib/site-config.ts');

// Lo que pone Compose (infra/compose.production.yaml) con el .env de pruebas y con el de producción.
const pruebas = { SITE_URL: 'https://pruebas.planta14.com', SITE_INDEXABLE: 'false', CONTENT_SOURCE: 'payload' };
const produccion = { SITE_URL: 'https://planta14.com', SITE_INDEXABLE: 'true', CONTENT_SOURCE: 'payload' };
assert.equal(configuredSiteUrl(pruebas), 'https://pruebas.planta14.com');
assert.equal(isIndexable(pruebas), false);
for (const path of ['/', '/noticia/x', '/mieres', '/fiestas']) assert.equal(robotsHeader(path, pruebas), 'noindex, nofollow', `pruebas: noindex en ${path}`);
assert.equal(configuredSiteUrl(produccion), 'https://planta14.com');
assert.equal(isIndexable(produccion), true);
for (const path of ['/', '/noticia/x', '/mieres', '/fiestas', '/etiqueta/mineria']) assert.equal(robotsHeader(path, produccion), null, `producción: indexable ${path}`);
for (const path of ['/cms', '/api/health', '/mieres/panel', '/buscar', '/vista-previa/noticia/1']) assert.equal(robotsHeader(path, produccion), 'noindex, nofollow', `producción: privada ${path}`);
// Sin la decisión explícita, nunca se indexa (demo, copia local o variable olvidada).
assert.equal(isIndexable({ SITE_URL: 'https://planta14.com', CONTENT_SOURCE: 'payload' }), false);
assert.equal(isIndexable({ ...produccion, CONTENT_SOURCE: 'demo' }), false);
assert.throws(() => configuredSiteUrl({ SITE_URL: 'https://planta14.com/ruta' }), /origen/);

// Todas las direcciones absolutas salen de SITE_URL o CMS_SERVER_URL (Compose las fija desde SITE_DOMAIN): ni el
// código ni las plantillas llevan un dominio escrito a mano.
const files = ['app', 'lib', 'cms', 'components'].flatMap(dir => fs.readdirSync(dir, { recursive: true }).map(f => `${dir}/${f}`))
  .filter(f => /\.(ts|tsx|mjs)$/.test(f) && !f.includes('migrations') && !f.startsWith('lib/mock-data') && !f.startsWith('lib/magazine'));
const hard = files.filter(f => /https?:\/\/(www\.|pruebas\.)?planta14\.com(?!;)/.test(fs.readFileSync(f, 'utf8').replace(/User-Agent[^\n]*|USER_AGENT[^\n]*/g, '')));
assert.deepEqual(hard, [], `dominio escrito a mano en: ${hard.join(', ')}`);
const compose = fs.readFileSync('infra/compose.production.yaml', 'utf8');
assert.match(compose, /SITE_URL: https:\/\/\$\{SITE_DOMAIN/); assert.match(compose, /CMS_SERVER_URL: https:\/\/\$\{SITE_DOMAIN/);
// robots.txt enlaza los sitemaps solo si se indexa (app/robots.ts) y el de Google News tiene la ventana de 48 horas.
assert.match(fs.readFileSync('app/robots.ts', 'utf8'), /if \(!isIndexable\(\)\) return \{ rules: \{ userAgent: "\*", disallow: "\/" \} \};/);
assert.match(fs.readFileSync('app/(frontend)/sitemap-noticias.xml/route.ts', 'utf8'), /2 \* 24 \* 3600 \* 1000/);
console.log('PASS: domain configuration: pruebas stays noindex with its own URLs; production (SITE_INDEXABLE=true, SITE_URL=https://planta14.com) is indexable except private areas; no hard-coded domain; robots links sitemaps only when indexable');
