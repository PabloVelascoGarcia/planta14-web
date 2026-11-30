// Caché de páginas y datos de Next (cacheHandler en next.config.mjs), en la memoria del proceso de la web.
//
// - Solo guarda lo que se genera con la web en marcha: nunca lo que se pregeneró al compilar (la imagen se compila sin
//   base de datos, en modo demostración). Cada despliegue arranca con la caché vacía.
// - Tamaño acotado (PAGE_CACHE_MB, 96 MiB por defecto): al pasarse, salen primero las entradas menos usadas.
// - Cualquier revalidación (revalidatePath o revalidateTag: al publicar, editar, despublicar o borrar en el CMS o en el
//   panel) vacía la caché entera: la siguiente visita a cualquier página la fabrica de nuevo con lo publicado.
// - Las páginas que dependen de quien las ve (CMS, panel, vista previa: leen cookies o cabeceras) son dinámicas y Next
//   nunca las guarda aquí.
//
// Next crea una instancia por petición: el almacén es del módulo (uno por proceso).
const LIMIT = Math.max(8, Number(process.env.PAGE_CACHE_MB) || 96) * 1024 * 1024;
// En globalThis: Next carga este archivo por su cuenta y el código de la web (empaquetado) lo ve como otro módulo.
const state = (globalThis.__planta14PageCache ??= { store: new Map(), bytes: 0, flushedAt: 0, hits: 0, misses: 0 });
const store = state.store; // clave → { value, lastModified, tags, size } (orden de inserción = orden de uso)

function sizeOf(value) {
  if (!value) return 0;
  let n = 0;
  if (typeof value.html === 'string') n += value.html.length;
  if (value.rscData?.byteLength) n += value.rscData.byteLength;
  if (value.segmentData instanceof Map) for (const v of value.segmentData.values()) n += v?.byteLength ?? 0;
  if (value.body?.byteLength) n += value.body.byteLength;
  if (value.data) { try { n += JSON.stringify(value.data).length; } catch { n += 1024; } }
  return n + 512;
}
function flush() {
  store.clear();
  state.bytes = 0;
  state.flushedAt = Date.now();
}
function remove(key) {
  const entry = store.get(key);
  if (!entry) return;
  state.bytes -= entry.size;
  store.delete(key);
}

export default class PageCacheHandler {
  constructor() {}

  async get(key) {
    const entry = store.get(key);
    if (!entry) { state.misses++; return null; }
    state.hits++;
    // Más usada: al final.
    store.delete(key); store.set(key, entry);
    return { value: entry.value, lastModified: entry.lastModified };
  }

  async set(key, data, ctx) {
    remove(key);
    if (!data) return;
    const size = sizeOf(data);
    if (size > LIMIT / 4) return; // una sola entrada nunca se come la caché
    store.set(key, { value: data, lastModified: Date.now(), tags: ctx?.tags ?? [], size });
    state.bytes += size;
    for (const old of store.keys()) { if (state.bytes <= LIMIT) break; remove(old); }
  }

  async revalidateTag() {
    flush();
    // Una página o un dato que se estaba fabricando con lo anterior puede guardarse justo después de vaciar: se vacía
    // otra vez a los 10 segundos para que no se quede.
    clearTimeout(state.again);
    state.again = setTimeout(flush, Number(process.env.PAGE_CACHE_REFLUSH_MS) || 10_000);
    state.again.unref?.();
  }

  resetRequestCache() {}
}

/** Estado de la caché (para /api/health y las pruebas). */
export function pageCacheStats() {
  return { entries: store.size, bytes: state.bytes, hits: state.hits, misses: state.misses, flushedAt: state.flushedAt ? new Date(state.flushedAt).toISOString() : null };
}
