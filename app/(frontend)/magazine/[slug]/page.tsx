import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MagazinePieceView } from "@/components/magazine-view";
import { getMagazineSettings, magazinePieces } from "@/lib/magazine-content";
import { absoluteUrl } from "@/lib/site-config";
import "../magazine.css";

// Una pieza del magazine. Ya hecha y renovada como el resto; con «Magazine activo» desmarcado da 404.
export const revalidate = 300;
export function generateStaticParams() { return []; }

async function find(slug: string) {
  const settings = await getMagazineSettings();
  if (!settings.active) return null;
  const pieces = await magazinePieces();
  const piece = pieces.find(p => p.slug === slug);
  return piece ? { settings, piece, more: pieces.filter(p => p.id !== piece.id).slice(0, 4) } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const found = await find((await params).slug);
  if (!found) return { title: "Página no encontrada", robots: { index: false, follow: false } };
  const { piece, settings } = found;
  return { title: `${piece.title} · ${settings.name}`, description: piece.excerpt, alternates: { canonical: `/magazine/${piece.slug}` },
    openGraph: { title: piece.title, description: piece.excerpt, type: "article", siteName: "Planta 14", locale: "es_ES", url: absoluteUrl(`/magazine/${piece.slug}`),
      ...(piece.image ? { images: [{ url: piece.image.url, alt: piece.image.alt }] } : {}), ...(piece.publishedAt ? { publishedTime: piece.publishedAt } : {}) } };
}

export default async function MagazinePiecePage({ params }: { params: Promise<{ slug: string }> }) {
  const found = await find((await params).slug);
  if (!found) notFound();
  return <MagazinePieceView {...found} />;
}
