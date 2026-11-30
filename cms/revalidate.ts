import { createHash } from 'node:crypto';
import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, CollectionConfig, GlobalConfig } from 'payload';

// Las páginas públicas se sirven ya hechas (lib/page-cache-handler.mjs). Al crear, cambiar, publicar, despublicar o
// borrar cualquier contenido público (noticias, imágenes, fiestas, cartas, autores, secciones, etiquetas, concejos,
// espacios y contenido municipal, «Útil» y los ajustes globales), se vacía toda la caché: la siguiente visita a
// cualquier página ya lo ve. Fuera de una petición de Next (scripts, migraciones, tareas programadas) no hay nada que
// revalidar y se ignora: esas páginas se renuevan solas en como mucho un minuto o cinco (según la página).
export async function revalidateSite() {
  try {
    const { revalidatePath } = await import('next/cache');
    revalidatePath('/', 'layout');
  } catch {
    // Fuera de una petición de Next (importadores en el contenedor de migraciones, scripts, pruebas, tareas del
    // servidor): se avisa a la web por su dirección interna, que vacía la caché. Si no responde, las páginas se
    // renuevan solas (como mucho en un minuto o cinco, según la página).
    await notifyWeb().catch(() => undefined);
  }
}
/** Contraseña de /api/revalidar, derivada del secreto de Payload (lo comparten la web y el contenedor de migraciones). */
export function revalidateToken() {
  const secret = process.env.PAYLOAD_SECRET ?? '';
  return secret ? createHash('sha256').update(`planta14-revalidar:${secret}`).digest('hex') : '';
}
async function notifyWeb() {
  const base = (process.env.REVALIDATE_URL || process.env.CMS_SERVER_URL || '').replace(/\/+$/, '');
  const token = revalidateToken();
  if (!base || !token) return;
  await fetch(`${base}/api/revalidar`, { method: 'POST', headers: { 'x-planta14-revalidar': token }, signal: AbortSignal.timeout(3000) });
}
/**
 * Tras guardar: solo si cambia algo que se ve en la web. En las colecciones con borradores, guardar un borrador que nunca
 * estuvo publicado (o el guardado automático del CMS mientras se escribe) no toca la web y no vacía la caché.
 */
export const revalidateAfterChange: CollectionAfterChangeHook = async ({ doc, previousDoc, collection }) => {
  const drafts = Boolean(typeof collection?.versions === 'object' && collection.versions?.drafts);
  const published = (d: unknown) => (d as { _status?: string } | undefined)?._status === 'published';
  if (drafts && !published(doc) && !published(previousDoc)) return doc;
  await revalidateSite();
  return doc;
};
export const revalidateAfterDelete: CollectionAfterDeleteHook = async ({ doc }) => { await revalidateSite(); return doc; };

/** Colecciones internas: nunca se ven en la web pública (las cuentas cambian en cada inicio de sesión). */
const INTERNAL = new Set(['users', 'notifications', 'suggestions', 'subscribers', 'newsletters', 'audit-log', 'public-media-ops']);
/** Añade la revalidación a toda colección pública (si no la tiene ya). */
export function withSiteRevalidation(collection: CollectionConfig): CollectionConfig {
  if (INTERNAL.has(collection.slug)) return collection;
  const hooks = collection.hooks ?? {};
  const has = (list: unknown[] | undefined, fn: unknown) => (list ?? []).includes(fn);
  return { ...collection, hooks: { ...hooks,
    afterChange: has(hooks.afterChange, revalidateAfterChange) ? hooks.afterChange : [...(hooks.afterChange ?? []), revalidateAfterChange],
    afterDelete: has(hooks.afterDelete, revalidateAfterDelete) ? hooks.afterDelete : [...(hooks.afterDelete ?? []), revalidateAfterDelete] } };
}
/** Ajustes globales públicos (última hora, lemas, pie, principios, fiestas, cartas). */
export function withGlobalRevalidation(global: GlobalConfig): GlobalConfig {
  if (global.slug === 'newsroom-settings') return global;
  return { ...global, hooks: { ...global.hooks, afterChange: [...(global.hooks?.afterChange ?? []), async ({ doc }) => { await revalidateSite(); return doc; }] } };
}
