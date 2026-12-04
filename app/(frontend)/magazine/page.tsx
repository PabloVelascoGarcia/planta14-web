import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MagazineHome } from "@/components/magazine-view";
import { getMagazineSettings, magazinePieces } from "@/lib/magazine-content";
import "./magazine.css";

// Portada del magazine. Ya hecha y renovada como el resto (caché de páginas); con «Magazine activo» desmarcado da 404.
export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getMagazineSettings();
  if (!settings.active) return { title: "Página no encontrada", robots: { index: false, follow: false } };
  return { title: settings.name, description: settings.tagline || `${settings.name}: reportajes, entrevistas y columnas de Planta 14.`, alternates: { canonical: "/magazine" },
    openGraph: { title: `${settings.name} · Planta 14`, description: settings.tagline, type: "website", siteName: "Planta 14", locale: "es_ES" } };
}

export default async function MagazinePage() {
  const settings = await getMagazineSettings();
  if (!settings.active) notFound();
  return <MagazineHome settings={settings} pieces={(await magazinePieces()).slice(0, 13)} />;
}
