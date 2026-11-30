#!/usr/bin/env node
// Prueba de carga de la web pública (docs/PASO-A-PLANTA14.md, «Prueba de carga»). Se lanza desde el PC de Pablo contra
// pruebas.planta14.com, con la contraseña común en una variable de entorno (nunca en la línea de órdenes):
//
//   PRUEBAS_CLAVE='…' node scripts/prueba-carga.mjs --ssh planta14@87.106.30.18
//
// Simula N lectores a la vez (50 por defecto) durante M minutos (5 por defecto) recorriendo portada, noticias, páginas de
// concejo, «Útil» y fiestas, con una pausa de lectura entre páginas. Solo peticiones GET de páginas públicas: nunca el
// CMS, el panel, la API de escritura ni el inicio de sesión (así fail2ban, que solo vigila los inicios de sesión
// fallidos, no puede bloquear la IP). Con --ssh, una sola conexión SSH toma la memoria y la CPU de los contenedores cada
// 15 segundos (ufw limita las conexiones nuevas al puerto 22, no las que siguen abiertas).
//
// Saca: peticiones, errores (por código), tiempos (mediana, p95, p99, máximo) por tipo de página, memoria máxima de
// cada contenedor y si alguno se ha reiniciado. Guarda el informe en prueba-carga-AAAAMMDD-HHMM.json.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
for (const [i, a] of args.entries()) if (a.startsWith('--') && !['--base', '--usuarios', '--minutos', '--ssh', '--usuario', '--pausa'].includes(a)) { console.error(`Opción no reconocida: ${a}`); process.exit(2); } else if (!a.startsWith('--') && !args[i - 1]?.startsWith('--')) { console.error(`Argumento sin opción: ${a}`); process.exit(2); }
const base = opt('base', 'https://pruebas.planta14.com').replace(/\/$/, '');
const users = Number(opt('usuarios', 50)), minutes = Number(opt('minutos', 5)), pauseMs = Number(opt('pausa', 2000));
const ssh = opt('ssh', null);
const user = opt('usuario', 'planta14'), password = process.env.PRUEBAS_CLAVE ?? '';
if (!password && /pruebas\./.test(base)) { console.error('Falta la contraseña común: PRUEBAS_CLAVE=\'…\' node scripts/prueba-carga.mjs'); process.exit(2); }
const headers = { 'User-Agent': 'Planta14-PruebaDeCarga/1.0', ...(password ? { Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` } : {}) };

// --- Páginas: fijas, más las noticias y fiestas que enlace la propia web (sin el CMS ni el panel).
const TOWNS = ['mieres', 'lena', 'aller', 'morcin', 'riosa', 'ribera-de-arriba'];
const get = async path => {
  const start = performance.now();
  try {
    const response = await fetch(`${base}${path}`, { headers, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    const body = await response.text();
    return { status: response.status, ms: performance.now() - start, body };
  } catch (error) { return { status: error?.name === 'TimeoutError' ? 'tiempo agotado' : 'sin conexión', ms: performance.now() - start, body: '' }; }
};
const health = await get('/api/health');
if (health.status !== 200) { console.error(`/api/health no responde 200 (${health.status}): no se lanza la prueba.`); process.exit(1); }
const home = await get('/');
if (home.status === 401) { console.error('La contraseña común no es correcta (401). No se lanza la prueba: repetir con contraseña mala no bloquea, pero no sirve.'); process.exit(1); }
const links = (html, re) => [...new Set([...html.matchAll(re)].map(m => m[1]))];
const fiestasPage = await get('/fiestas');
const pages = {
  portada: ['/'],
  noticia: links(home.body, /href="(\/noticia\/[a-z0-9-]+)"/g).slice(0, 20),
  concejo: TOWNS.map(t => `/${t}`),
  util: ['/util', ...TOWNS.map(t => `/${t}/util`)],
  fiestas: ['/fiestas', ...links(fiestasPage.body, /href="(\/fiestas\/[a-z0-9-]+)"/g).filter(p => p !== '/fiestas/enviar').slice(0, 10)],
};
// Solo páginas que responden 200 (p. ej. «Útil» de un concejo sin espacio activo da 404): se comprueban una vez antes.
for (const kind of Object.keys(pages)) {
  const ok = [];
  for (const p of pages[kind]) { const r = await get(p); if (r.status === 200) ok.push(p); else console.log(`  (fuera de la prueba: ${p} responde ${r.status})`); }
  pages[kind] = ok.length ? ok : ['/'];
}
// Reparto aproximado de lo que leen los lectores.
const mix = [['portada', 25], ['noticia', 40], ['concejo', 15], ['util', 10], ['fiestas', 10]];
const total = mix.reduce((s, [, w]) => s + w, 0);
const pick = () => { let r = Math.random() * total; for (const [kind, w] of mix) { if ((r -= w) < 0) { const list = pages[kind]; return [kind, list[Math.floor(Math.random() * list.length)]]; } } return ['portada', '/']; };

// --- Memoria y CPU del servidor por una sola conexión SSH (docker stats cada 15 s).
const memory = {}; const restarts = {};
let monitor = null;
if (ssh) {
  const remote = `docker inspect --format '{{.Name}} {{.State.StartedAt}}' $(docker ps -q); echo ---; while true; do docker stats --no-stream --format '{{.Name}};{{.MemUsage}};{{.CPUPerc}}'; echo ---; sleep 15; done`;
  monitor = spawn('ssh', ['-o', 'BatchMode=yes', ssh, remote], { stdio: ['ignore', 'pipe', 'inherit'] });
  let buffer = '', first = true;
  monitor.stdout.on('data', chunk => {
    buffer += chunk; let i;
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, i).trim(); buffer = buffer.slice(i + 1);
      if (line === '---') { first = false; continue; }
      if (first) { const [name, started] = line.replace(/^\//, '').split(' '); restarts[name] = { before: started }; continue; }
      const [name, usage, cpu] = line.split(';'); if (!usage) continue;
      const used = usage.split('/')[0].trim(); const mib = parseFloat(used) * (/GiB/.test(used) ? 1024 : /KiB/.test(used) ? 1 / 1024 : 1);
      const limit = usage.split('/')[1]?.trim();
      const m = memory[name] ??= { maxMiB: 0, limit, maxCpu: 0 };
      m.maxMiB = Math.max(m.maxMiB, Math.round(mib)); m.maxCpu = Math.max(m.maxCpu, parseFloat(cpu) || 0);
    }
  });
}

// --- Carga.
const results = []; const until = Date.now() + minutes * 60_000;
console.log(`Prueba de carga: ${users} lectores durante ${minutes} min contra ${base} (${Object.values(pages).flat().length} páginas distintas)…`);
const reader = async () => {
  await new Promise(r => setTimeout(r, Math.random() * pauseMs * 2));
  while (Date.now() < until) {
    const [kind, path] = pick();
    const r = await get(path);
    results.push({ kind, path, status: r.status, ms: r.ms });
    await new Promise(res => setTimeout(res, pauseMs * (0.5 + Math.random())));
  }
};
const progress = setInterval(() => process.stdout.write(`  ${results.length} peticiones, ${results.filter(r => r.status !== 200).length} con error…\n`), 30_000);
await Promise.all(Array.from({ length: users }, reader));
clearInterval(progress);

// Estado de los contenedores al final (para ver reinicios) y fin del monitor.
if (ssh) {
  await new Promise(r => setTimeout(r, 16_000));
  monitor.kill();
  const after = await new Promise(resolve => { let out = ''; const p = spawn('ssh', ['-o', 'BatchMode=yes', ssh, "docker inspect --format '{{.Name}} {{.State.StartedAt}}' $(docker ps -q)"]); p.stdout.on('data', d => { out += d; }); p.on('close', () => resolve(out)); });
  for (const line of after.trim().split('\n')) { const [name, started] = line.replace(/^\//, '').split(' '); (restarts[name] ??= {}).after = started; }
}

// --- Informe.
const pct = (list, p) => { if (!list.length) return null; const s = [...list].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]); };
const summary = (list) => ({ peticiones: list.length, errores: list.filter(r => r.status !== 200).length, mediana: pct(list.map(r => r.ms), 0.5), p95: pct(list.map(r => r.ms), 0.95), p99: pct(list.map(r => r.ms), 0.99), maximo: pct(list.map(r => r.ms), 1) });
const byKind = Object.fromEntries(mix.map(([kind]) => [kind, summary(results.filter(r => r.kind === kind))]));
const statuses = results.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {});
const all = summary(results);
const report = { base, usuarios: users, minutos: minutes, fecha: new Date().toISOString(), total: all, porTipo: byKind, codigos: statuses, memoria: memory, contenedores: restarts };
// Umbrales aceptables (docs/PASO-A-PLANTA14.md).
const checks = [
  ['errores por debajo del 1 %', all.errores / Math.max(1, all.peticiones) < 0.01],
  ['ningún error 5xx ni tiempo agotado', !Object.keys(statuses).some(s => /^5|tiempo|conexión/.test(s))],
  ['p95 de todas las páginas por debajo de 1,5 s', (all.p95 ?? Infinity) < 1500],
  ['p95 de la portada por debajo de 1 s', (byKind.portada.p95 ?? Infinity) < 1000],
  ...(ssh ? [['memoria de la web por debajo del 85 % de su límite', Object.entries(memory).filter(([n]) => /app/.test(n)).every(([, m]) => !m.limit || m.maxMiB < 0.85 * parseFloat(m.limit) * (/GiB/.test(m.limit) ? 1024 : 1))],
    ['ningún contenedor reiniciado (misma hora de arranque antes y después)', Object.values(restarts).every(c => !c.before || c.after === c.before)]] : []),
];
report.umbrales = Object.fromEntries(checks);
const file = `prueba-carga-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/^(\d{8})/, '$1-')}.json`;
writeFileSync(file, JSON.stringify(report, null, 2));
console.log(`\nPeticiones: ${all.peticiones} · errores: ${all.errores} · códigos: ${JSON.stringify(statuses)}`);
console.log('Tiempos en ms (mediana / p95 / p99 / máximo):');
for (const [kind, s] of Object.entries(byKind)) console.log(`  ${kind.padEnd(8)} ${s.peticiones ? `${s.mediana} / ${s.p95} / ${s.p99} / ${s.maximo}  (${s.peticiones} peticiones, ${s.errores} errores)` : 'sin peticiones'}`);
if (ssh) { console.log('Memoria máxima (y CPU máxima) por contenedor:'); for (const [name, m] of Object.entries(memory)) console.log(`  ${name.padEnd(28)} ${m.maxMiB} MiB de ${m.limit ?? '?'} · CPU ${m.maxCpu.toFixed(0)} %`); }
console.log('\nUmbrales:'); for (const [desc, ok] of checks) console.log(`  ${ok ? 'OK   ' : 'FALLO'} ${desc}`);
console.log(`\nInforme completo en ${file}`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
