import { siteUrl, isIndexable } from "@/lib/site-config";
import type { MetadataRoute } from "next";
import { getArticles, getAuthors, getGalleryArticles, getTagCounts } from "@/lib/cms";
import { MULTIMEDIA_MIN, TAG_INDEX_MIN } from "@/lib/taxonomy";
import { territories, topics } from "@/lib/mock-data";
import { slugify } from "@/lib/utils";

const baseUrl = siteUrl;
// Per request: only published content, and nothing unless SITE_INDEXABLE=true.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isIndexable()) return [];
  const articles = await getArticles();
  const authors = await getAuthors();
  const spaces = await (await import('@/lib/payload-content')).payloadSpaces();
  const staticRoutes = ["", "/opinion", "/agenda", "/fiestas", "/cartas", "/publicidad", "/contacto", "/principios", "/normas-cartas", "/aviso-legal", "/privacidad", "/cookies"].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date()
  }));

  const articleRoutes = articles.map((article) => ({
    url: `${baseUrl}/noticia/${article.slug}`,
    lastModified: Number.isNaN(Date.parse(article.date)) ? undefined : new Date(article.date)
  }));

  const comarcaRoutes = Object.keys(territories).map((comarca) => ({
    url: `${baseUrl}/comarca/${slugify(comarca)}`,
    lastModified: new Date()
  }));

  const concejoRoutes = Object.values(territories).flat().map((concejo) => ({
    url: `${baseUrl}/concejo/${slugify(concejo)}`,
    lastModified: new Date()
  }));

  const topicRoutes = topics.map((topic) => ({
    url: `${baseUrl}/tema/${slugify(topic)}`,
    lastModified: new Date()
  }));

  const authorRoutes = authors.map((author) => ({
    url: `${baseUrl}/autor/${author.slug}`,
    lastModified: new Date()
  }));

  const municipalRoutes = spaces.map(space => ({ url: `${baseUrl}/${encodeURIComponent(space.id)}` }));
  // «Útil»: lo general siempre; las páginas «Ver todos» solo de los concejos con el espacio activo y el servicio visible.
  const { activeTowns, hiddenByConcejo, UTIL_LIST_TYPES } = await import("@/lib/util");
  const [active, hidden] = await Promise.all([activeTowns(), hiddenByConcejo()]);
  const utilRoutes = [
    ...["/util", "/util/patrimonio", "/util/rutas", "/util/subvenciones", "/util/empleo"].map(route => ({ url: `${baseUrl}${route}` })),
    ...[...active].map(town => ({ url: `${baseUrl}/${town}/util` })),
    ...[...active].flatMap(town => Object.keys(UTIL_LIST_TYPES).filter(type => !(hidden[town] ?? []).includes(type)).map(type => ({ url: `${baseUrl}/${town}/util/${type}` }))),
  ];
  // Etiquetas con al menos 2 noticias y /multimedia con al menos 6 galerías (las demás no se indexan).
  const tagRoutes = (await getTagCounts()).filter(tag => tag.count >= TAG_INDEX_MIN).map(tag => ({ url: `${baseUrl}/etiqueta/${tag.slug}` }));
  const multimediaRoutes = (await getGalleryArticles()).length >= MULTIMEDIA_MIN ? [{ url: `${baseUrl}/multimedia` }] : [];
  // Fiestas publicadas con fecha confirmada (las mismas que se ven en la web).
  const fiestaRoutes = (await (await import("@/lib/fiestas")).getFiestas()).map(f => ({ url: `${baseUrl}/fiestas/${f.slug}` }));
  // Magazine: solo con «Magazine activo» (si no, ni su portada ni sus piezas).
  const magazinePieces = await (await import("@/lib/magazine-content")).publicMagazinePieces();
  const magazineRoutes = (await (await import("@/lib/magazine-content")).getMagazineSettings()).active
    ? [{ url: `${baseUrl}/magazine` }, ...magazinePieces.map(p => ({ url: `${baseUrl}/magazine/${p.slug}`, ...(p.publishedAt ? { lastModified: new Date(p.publishedAt) } : {}) }))] : [];
  return [...staticRoutes, ...magazineRoutes, ...fiestaRoutes, ...utilRoutes, ...articleRoutes, ...tagRoutes, ...multimediaRoutes, ...comarcaRoutes, ...concejoRoutes, ...topicRoutes, ...authorRoutes, ...municipalRoutes];
}
