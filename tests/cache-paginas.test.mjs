// Tras `npm run build`: las páginas públicas se sirven ya hechas (ISR) y no se fabrican en cada visita. Falla si la
// portada (u otra página pública principal) vuelve a ser dinámica, por ejemplo por un `force-dynamic` en el layout, por
// leer cookies o cabeceras o por usar la dirección (searchParams) al pintarla.
import assert from 'node:assert/strict';
import fs from 'node:fs';
assert.ok(fs.existsSync('.next/prerender-manifest.json'), 'Ejecuta antes npm run build');
const manifest = JSON.parse(fs.readFileSync('.next/prerender-manifest.json', 'utf8'));
const cached = (route, max) => {
  const entry = manifest.routes[route] ?? manifest.dynamicRoutes[route];
  assert.ok(entry, `${route}: se fabrica en cada visita (no está en la caché de páginas)`);
  const seconds = entry.initialRevalidateSeconds ?? entry.fallbackRevalidate;
  assert.ok(typeof seconds === 'number' && seconds > 0 && seconds <= max, `${route}: revalidación ${seconds} s (se espera entre 1 y ${max})`);
};
cached('/', 60);
for (const route of ['/agenda', '/util', '/opinion', '/magazine']) cached(route, 300);
for (const route of ['/noticia/[slug]', '/[municipality]', '/[municipality]/util', '/tema/[slug]', '/fiestas/[slug]', '/comarca/[slug]', '/magazine/[slug]']) {
  assert.ok(manifest.dynamicRoutes[route], `${route}: se fabrica en cada visita (no está en la caché de páginas)`);
}
const config = fs.readFileSync('next.config.mjs', 'utf8');
assert.match(config, /cacheHandler: fileURLToPath\(new URL\('\.\/lib\/page-cache-handler\.mjs'/, 'caché propia (no la de la compilación)');
assert.doesNotMatch(fs.readFileSync('app/(frontend)/layout.tsx', 'utf8'), /force-dynamic/, 'el layout público no puede ser dinámico');
console.log('PASS: public pages are served pre-rendered (ISR): home (≤ 60 s), agenda, Útil, opinion, news, municipal space, Útil per concejo, section, fiestas, comarca and the magazine; own in-memory cache handler; no force-dynamic in the public layout');
