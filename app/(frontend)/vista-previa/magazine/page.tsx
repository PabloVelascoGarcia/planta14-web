import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { contentSource } from "@/lib/content-source";
import { MagazineHome } from "@/components/magazine-view";
import "../../magazine/magazine.css";

// Vista previa de la portada del magazine (también con el magazine desactivado y con los borradores: la última versión
// de cada pieza). Solo la redacción y la administración con sesión en el CMS.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Vista previa del magazine", robots: { index: false, follow: false } };

export default async function MagazineHomePreview() {
  if (contentSource() !== "payload") notFound();
  const { contentClient } = await import("@/lib/payload-content");
  const payload = await contentClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user || user.collection !== "users" || !["admin", "editor"].includes(String(user.role))) notFound();
  const docs = (await payload.find({ collection: "magazine", draft: true, depth: 2, sort: "-updatedAt", limit: 13, user, overrideAccess: false })).docs;
  const { magazinePiece, getMagazineSettings } = await import("@/lib/magazine-content");
  const [pieces, settings] = await Promise.all([Promise.all(docs.map(doc => magazinePiece(doc as never, true))), getMagazineSettings()]);
  return <>
    <p className="mz-preview" data-preview="on">Vista previa del magazine · Con borradores{settings.active ? "" : " · El magazine está desactivado: el público no lo ve"}</p>
    <MagazineHome settings={settings} pieces={pieces} preview />
  </>;
}
