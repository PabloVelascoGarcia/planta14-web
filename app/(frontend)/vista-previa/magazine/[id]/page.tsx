import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { contentSource } from "@/lib/content-source";
import { MagazinePieceView } from "@/components/magazine-view";
import "../../../magazine/magazine.css";

// Vista previa de una pieza del magazine (también borradores y con el magazine desactivado). Solo la redacción y la
// administración con sesión en el CMS; nunca se indexa ni se guarda en caché.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Vista previa", robots: { index: false, follow: false } };

export default async function MagazinePiecePreview({ params }: { params: Promise<{ id: string }> }) {
  if (contentSource() !== "payload") notFound();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { contentClient } = await import("@/lib/payload-content");
  const payload = await contentClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user || user.collection !== "users" || !["admin", "editor"].includes(String(user.role))) notFound();
  const doc = await payload.findByID({ collection: "magazine", id: Number(id), draft: true, depth: 2, user, overrideAccess: false }).catch(() => null);
  if (!doc) notFound();
  const { magazinePiece, getMagazineSettings } = await import("@/lib/magazine-content");
  const [piece, settings] = await Promise.all([magazinePiece(doc as never, true), getMagazineSettings()]);
  return <>
    <p className="mz-preview" data-preview="on">Vista previa · {doc._status === "published" ? "Publicada" : "Borrador"}{settings.active ? "" : " · El magazine está desactivado: el público no lo ve"}</p>
    <MagazinePieceView settings={settings} piece={piece} />
  </>;
}
