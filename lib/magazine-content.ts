import type { Media } from "@/cms/payload-types";
import type { LexicalState } from "./rich-text";
import { isLexical, toLexical } from "./rich-text";
import { contentSource } from "./content-source";
import { cachedData } from "./data-cache";
import { DEFAULT_MAGAZINE_NAME, DEFAULT_MAGAZINE_TAGLINE, magazineKindLabel } from "../cms/magazine";

// Magazine (cms/magazine.ts): ajustes y piezas publicadas, compartidos entre visitas como el resto (lib/data-cache.ts) y
// renovados al publicar. Sin CMS (demo) no hay magazine.

export type MagazineSettings = { active: boolean; name: string; tagline: string };
export type MagazineImage = { url: string; srcSet?: string; alt: string; credit: string; width?: number; height?: number; focus?: string; ai?: boolean; graphic?: boolean };
export type MagazinePiece = {
  id: number; slug: string; title: string; kind: string; kindLabel: string; excerpt: string;
  author: { name: string; slug: string; role?: string };
  publishedAt: string | null; image: MagazineImage | null; imageCaption: string; body: LexicalState | null;
};

async function readSettings(): Promise<MagazineSettings> {
  const off = { active: false, name: DEFAULT_MAGAZINE_NAME, tagline: DEFAULT_MAGAZINE_TAGLINE };
  if (contentSource() !== "payload") return off;
  const { contentClient } = await import("./payload-content");
  const doc = await (await contentClient()).findGlobal({ slug: "magazine-settings", depth: 0, overrideAccess: true }).catch(() => null);
  return { active: Boolean(doc?.active), name: doc?.name?.trim() || DEFAULT_MAGAZINE_NAME, tagline: doc?.tagline?.trim() ?? DEFAULT_MAGAZINE_TAGLINE };
}

type RawPiece = { id: number; slug?: string | null; title: string; kind?: string | null; excerpt?: string | null; author?: unknown; publishedAt?: string | null;
  image?: number | Media | null; imageCaption?: string | null; body?: unknown; bodyImages?: (number | Media)[] | null };

/** Pieza con sus imágenes públicas (o, en la vista previa, la dirección del CMS para quien tiene sesión). */
export async function magazinePiece(doc: RawPiece, preview = false): Promise<MagazinePiece> {
  const { publicImage, resolveBodyBlocks } = await import("./payload-content");
  const author = doc.author && typeof doc.author === "object" ? doc.author as { name?: string; slug?: string; role?: string | null } : null;
  const media = (value: number | Media | null | undefined): MagazineImage | null => {
    const image = publicImage(value);
    if (image || !preview || !value || typeof value !== "object") return image;
    const url = value.publicURL || value.sizes?.hero?.url || value.url;
    return url ? { url, alt: value.alt || "", credit: value.credit || "", width: value.width ?? undefined, height: value.height ?? undefined, ai: value.imageKind === "ia", graphic: value.imageKind === "grafico" } : null;
  };
  const rich = toLexical(doc.body);
  // En la vista previa los bloques llevan la imagen tal como llega del CMS (resolveBodyBlocks solo admite las públicas).
  const body = preview ? previewBody(rich, media) : resolveBodyBlocks(rich, doc.bodyImages);
  return {
    id: doc.id, slug: doc.slug ?? String(doc.id), title: doc.title, kind: doc.kind ?? "reportaje", kindLabel: magazineKindLabel(doc.kind), excerpt: doc.excerpt ?? "",
    author: { name: author?.name ?? "Planta 14", slug: author?.slug ?? "", ...(author?.role ? { role: author.role } : {}) },
    publishedAt: doc.publishedAt ?? null, image: media(doc.image), imageCaption: doc.imageCaption ?? "",
    body: isLexical(body) ? body : null,
  };
}

function previewBody(value: unknown, media: (v: number | Media | null | undefined) => MagazineImage | null): unknown {
  type N = { type?: string; children?: N[]; fields?: Record<string, unknown> };
  const walk = (node: N): N => {
    const f = node.fields;
    if (node.type === "block" && f?.blockType === "imagen") { const image = media(f.image as Media); return { ...node, fields: { ...f, image, credit: String(f.credit ?? "") || image?.credit || "" } }; }
    if (node.type === "block" && f?.blockType === "galeria") return { ...node, fields: { ...f, images: ((f.images as { image?: Media; credit?: string }[]) ?? []).map(item => { const image = media(item.image); return { ...item, image, credit: item.credit || image?.credit || "" }; }) } };
    return node.children ? { ...node, children: node.children.map(walk) } : node;
  };
  const root = (value as { root?: N } | null)?.root;
  return root ? { ...(value as object), root: walk(root) } : value;
}

async function readPieces(): Promise<MagazinePiece[]> {
  if (contentSource() !== "payload") return [];
  const { contentClient } = await import("./payload-content");
  const result = await (await contentClient()).find({ collection: "magazine", where: { _status: { equals: "published" } }, sort: "-publishedAt", depth: 2, limit: 200, overrideAccess: true });
  return Promise.all(result.docs.map(doc => magazinePiece(doc as unknown as RawPiece)));
}

/** Ajustes del magazine (activo, nombre, lema). */
export const getMagazineSettings = cachedData("magazine-ajustes", readSettings);
/** Piezas publicadas, de la más reciente a la más antigua. Solo se muestran con el magazine activo. */
export const magazinePieces = cachedData("magazine", readPieces);
/** Piezas que puede ver el público: ninguna si el magazine está desactivado. */
export async function publicMagazinePieces(): Promise<MagazinePiece[]> {
  return (await getMagazineSettings()).active ? magazinePieces() : [];
}
