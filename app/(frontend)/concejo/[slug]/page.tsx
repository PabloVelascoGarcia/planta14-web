import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getMunicipalSpace } from "@/lib/municipal-content";
import { ArticleListPage } from "@/components/article-list-page";
import { getArticlesByConcejo } from "@/lib/cms";
import { allConcejos, getComarcaFromConcejo, slugify } from "@/lib/utils";

// Casi siempre redirige al espacio del concejo (/[concejo]), que sí se sirve ya hecho. Se fabrica en cada visita: una
// redirección guardada en la caché de páginas sale con la cabecera Location repetida y el navegador no la sigue bien.
export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  return allConcejos().map((concejo) => ({ slug: slugify(concejo) }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const name = allConcejos().find((concejo) => slugify(concejo) === slug);
  return { title: name ? `${name}` : "Concejo", alternates: { canonical: `/concejo/${slug}` } };
}

export default async function ConcejoPage({ params }: PageProps) {
  const { slug } = await params;
  if (await getMunicipalSpace(slug)) redirect(`/${slug}`);
  const name = allConcejos().find((concejo) => slugify(concejo) === slug);
  const comarca = getComarcaFromConcejo(slug);

  if (!name || !comarca) {
    notFound();
  }

  return (
    <ArticleListPage
      title={name}
      description={`Noticias de ${name}, en la comarca del ${comarca}, con seguimiento de servicios, política local, cultura y vida vecinal.`}
      articles={await getArticlesByConcejo(slug)}
    />
  );
}
