import { cache } from "react";

/**
 * Lecturas de contenido publicadas, compartidas entre visitas (caché de datos de Next, lib/page-cache-handler.mjs) y,
 * dentro de una misma visita, leídas una sola vez (cache de React). Se renuevan solas cada `revalidate` segundos y al
 * momento cuando se publica, edita, despublica o borra algo (cms/revalidate.ts vacía toda la caché).
 * Fuera de una petición de Next (scripts, pruebas, tareas del servidor) no hay caché: se lee directamente.
 * Solo para contenido público: nunca datos que dependan de quien mira (sesión, borradores).
 */
export function cachedData<A extends unknown[], R>(key: string, read: (...args: A) => Promise<R>, revalidate = 60) {
  return cache(async (...args: A): Promise<R> => {
    let shared: () => Promise<R>;
    try {
      const { unstable_cache } = await import("next/cache");
      shared = unstable_cache(() => read(...args), ["planta14", key, JSON.stringify(args)], { revalidate, tags: ["contenido"] });
    } catch { return read(...args); }
    try { return await shared(); }
    catch (error) {
      // Sin caché de Next (fuera de una petición): lectura directa. Cualquier otro error, tal cual.
      if (/incrementalCache missing|static generation store missing|workStore|outside a request scope/i.test(String(error))) return read(...args);
      throw error;
    }
  });
}
