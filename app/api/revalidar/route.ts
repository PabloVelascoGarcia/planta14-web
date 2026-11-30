import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";

// Vacía la caché de páginas públicas (lib/page-cache-handler.mjs) cuando el contenido cambia FUERA del proceso de la
// web: importadores y tareas en el contenedor de migraciones, scripts, pruebas (cms/revalidate.ts la llama). Solo con
// la contraseña derivada de PAYLOAD_SECRET (cabecera); no devuelve ningún dato.
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { revalidateToken } = await import("@/cms/revalidate");
  const expected = Buffer.from(revalidateToken());
  const given = Buffer.from(request.headers.get("x-planta14-revalidar") ?? "");
  if (!expected.length || given.length !== expected.length || !timingSafeEqual(given, expected)) return new Response(null, { status: 404 });
  revalidatePath("/", "layout");
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
