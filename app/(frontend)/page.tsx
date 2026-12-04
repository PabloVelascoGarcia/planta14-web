import Link from "@/components/link";
import { sectionHref } from "@/lib/taxonomy";
import { AdSlot } from "@/components/ad-slot";
import { AgendaList, getAgendaItems } from "@/components/agenda-list";
import { ArticleCard } from "@/components/article-card";
import { ArticleImage, creditPrefix } from "@/components/article-image";
import { Newsletter } from "@/components/newsletter";
import { SectionHeading } from "@/components/section-heading";
import { getArticles } from "@/lib/cms";
import { jsonLdScript, organizationJsonLd } from "@/lib/seo";
import { territories } from "@/lib/mock-data";
import { slugify } from "@/lib/utils";
import { contentSource } from "@/lib/content-source";
import { frontPage } from "@/lib/front-page";
import { getMunicipalSpaces } from "@/lib/municipal-content";
import { fiestaDates, fiestasDaysBefore, getFiestas, madridToday, thisWeek } from "@/lib/fiestas";
import { getMagazineSettings, publicMagazinePieces } from "@/lib/magazine-content";

// Ya hecha y renovada como mucho cada minuto (y al momento al publicar: cms/revalidate.ts).
export const revalidate = 60;
export const metadata = { alternates: { canonical: "/" } };

export default async function Home() {
  const articles = await getArticles();
  const front = frontPage(articles);
  if (!front) return <div className="container-p14 py-20"><h1 className="font-serif text-5xl">Las cuencas tienen mucho que contar.</h1><p className="mt-5">Pronto encontrarás aquí nuestras primeras historias.</p></div>;
  const { main: mainArticle, latest, featured, caudal, opinion, more } = front;
  // «Tu ayuntamiento, aquí»: los espacios municipales activos; si no hay ninguno, la sección no sale.
  const townNames = new Map(Object.values(territories).flat().map(name => [slugify(name), name]));
  const townOrder = [...townNames.keys()];
  const activeSpaces = (await getMunicipalSpaces({ activos: true })).filter(space => townNames.has(space.id))
    .sort((a, b) => townOrder.indexOf(a.id) - townOrder.indexOf(b.id));

  // «Fiestas esta semana»: solo texto (sin carteles), desde N días antes (ajuste del CMS) hasta su último día. Sin fiestas,
  // no sale. Solo publicadas y con fecha confirmada (getFiestas ya deja fuera los borradores y «Fecha pendiente»).
  const [allFiestas, daysBefore] = await Promise.all([getFiestas(), fiestasDaysBefore()]);
  const magazine = { ...(await getMagazineSettings()), pieces: (await publicMagazinePieces()).slice(0, 3) };
  const weekFiestas = thisWeek(allFiestas, madridToday(), daysBefore).slice(0, 6);
  // Un bloque sin contenido no se pinta (ni su título ni «Ver todo»); el que queda solo en su fila ocupa todo el ancho.
  const agendaItems = await getAgendaItems(4);
  const closing = opinion.length ? opinion : more;

  return (
    <div className="pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(organizationJsonLd()) }} />
      <section className={`container-p14 front-opening${latest.length ? "" : " front-opening--solo"}`}>
        <article className="lead-story" data-block="principal">
          <div className="flex items-center gap-3 editorial-kicker"><Link href={`/concejo/${slugify(mainArticle.concejo)}`}>{mainArticle.concejo}</Link><span aria-hidden="true">/</span><Link href={sectionHref(mainArticle.topic)} data-main-section>{mainArticle.topic}</Link></div>
          <h1><Link href={`/noticia/${mainArticle.slug}`}>{mainArticle.title}</Link></h1>
          <p className="lead-excerpt">{mainArticle.excerpt}</p>
          <Link href={`/noticia/${mainArticle.slug}`} className="lead-image" aria-label={`Leer: ${mainArticle.title}`}>
            <ArticleImage article={mainArticle} sizes="lead" priority width={1400} height={788} />
          </Link>
          {mainArticle.imageCredit ? <p className="mt-2 text-[10px] text-steel">{creditPrefix({ ai: mainArticle.imageAI, graphic: mainArticle.imageGraphic }, "Fotografía")}: {mainArticle.imageCredit}</p> : null}
          <div className="lead-byline"><span>{mainArticle.author}</span><Link href={`/noticia/${mainArticle.slug}`}>Leer la historia <span aria-hidden="true">↗</span></Link></div>
        </article>
        {latest.length ? <aside className="opening-sidebar" data-block="en-portada">
          <SectionHeading title="En portada" />
          {latest.map((article, index) => <div key={article.slug} className="numbered-story"><span className="story-number">0{index + 1}</span><ArticleCard article={article} variant="compact" /></div>)}
          {agendaItems.length ? <Link className="editorial-link" href="/agenda">La agenda de las cuencas <span aria-hidden="true">↗</span></Link> : null}
        </aside> : null}
      </section>

      {featured.length ? <section className="container-p14 mt-10 grid gap-8 lg:grid-cols-[1fr_300px]">
        <div data-block="la-vida-aqui">
          <SectionHeading title="La vida aquí" />
          <div className="grid gap-6 md:grid-cols-3">
            {featured.map((article) => (
              <ArticleCard key={article.slug} article={article} />
            ))}
          </div>
        </div>
        <AdSlot tall />
      </section> : null}

      {/* «Tu ayuntamiento, aquí» solo con algún espacio municipal activo; sin ninguno, Caudal ocupa todo el ancho. */}
      {caudal.length || activeSpaces.length ? <section className={`container-p14 mt-12 grid gap-10 ${activeSpaces.length && caudal.length ? "lg:grid-cols-2" : ""}`}>
        {caudal.length ? <div data-block="caudal">
          <SectionHeading title="Caudal" href="/comarca/caudal" />
          {caudal.map((article) => (
            <ArticleCard key={article.slug} article={article} variant="horizontal" />
          ))}
        </div> : null}
        {activeSpaces.length ? <div data-block="ayuntamientos">
          <SectionHeading title="Tu ayuntamiento, aquí" />
          <p className="mt-4 text-lg leading-7 text-steel">Avisos, agenda y oportunidades. Un espacio propio para cada concejo, conectado con la vida del Caudal.</p>
          <div className="mt-6 flex flex-wrap gap-3">{activeSpaces.map(space => <Link key={space.id} href={`/${space.id}`} className="municipal-cta">Descubre el espacio de {townNames.get(space.id)} <span>↗</span></Link>)}</div>
        </div> : null}
      </section> : null}

      {weekFiestas.length ? <section className="container-p14 mt-12" data-block="fiestas" aria-labelledby="fiestas-portada">
        <div className="border-t-4 border-coal-950 pt-4">
          <h2 id="fiestas-portada" className="font-serif text-3xl font-black">Fiestas esta semana</h2>
          <ul className="mt-4 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {weekFiestas.map(f => <li key={f.slug} className="border-b border-coal-900/15 py-3"><Link href={`/fiestas/${f.slug}`} className="block font-serif text-xl font-black leading-tight hover:text-copper">{f.name}</Link><span className="mt-1 block text-[15px] text-coal-800">{f.village} · {f.town} · {fiestaDates(f)}</span></li>)}
          </ul>
          <Link href="/fiestas" className="mt-4 inline-flex min-h-11 items-center font-bold text-copper hover:underline">Calendario de fiestas ↗</Link>
        </div>
      </section> : null}

      {closing.length || agendaItems.length ? <section className={`container-p14 mt-12 grid gap-8 ${closing.length && agendaItems.length ? "lg:grid-cols-[1fr_0.85fr]" : ""}`}>
        {closing.length ? <div data-block="opinion">
          <SectionHeading title={opinion.length ? "Opinión" : "Más historias"} />
          {closing.map((article) => (
            <ArticleCard key={article.slug} article={article} variant="horizontal" />
          ))}
        </div> : null}
        {agendaItems.length ? <div data-block="agenda">
          <SectionHeading title="Para salir" href="/agenda" />
          <AgendaList items={agendaItems} />
        </div> : null}
      </section> : null}

      {/* El semanal es una maqueta de la demo (/niebla): no aparece con contenido real. */}
      {contentSource() === "demo" ? <section className="container-p14 mt-12 border-y border-coal-900/20 py-8" aria-label="El semanal de Planta 14">
        <p className="editorial-kicker">Magazine · Concepto de presentación</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5"><div><h2 className="font-serif text-4xl font-black">El semanal de Planta 14</h2><p className="mt-3 text-sm text-steel">Protagonistas y reportajes. Historias para leer con tiempo.</p></div><Link href="/niebla" className="text-sm font-bold">Explorar el magazine ↗</Link></div>
        <nav className="mt-5 flex flex-wrap gap-5 text-sm" aria-label="Propuestas del semanal"><Link href="/niebla/adrian-barbon">Protagonistas: Adrián Barbón ↗</Link><Link href="/niebla/volver-a-la-tierra">Reportaje: Volver a la tierra ↗</Link><Link href="/niebla/la-fiesta-antes-de-la-fiesta">Reportaje: La fiesta antes de la fiesta ↗</Link></nav>
        <p className="mt-4 text-xs text-steel">Propuestas editoriales de demostración; entrevistas y reportajes pendientes de realización.</p>
      </section> : null}

      {/* Magazine: solo con «Magazine activo» y alguna pieza publicada. */}
      {magazine.pieces.length ? <section className="magazine-band mt-12" aria-labelledby="magazine-band-title" data-block="magazine">
        <div className="container-p14 py-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="magazine-band-title" className="font-serif text-4xl font-black sm:text-5xl"><Link href="/magazine">{magazine.name}</Link></h2>
            <Link href="/magazine" className="text-sm font-bold">Ver {magazine.name} ↗</Link>
          </div>
          {magazine.tagline ? <p className="mt-2 text-[15px] text-[#cfc8bc]">{magazine.tagline}</p> : null}
          <div className="mt-7 grid gap-8 md:grid-cols-3">{magazine.pieces.map(piece => <article key={piece.id}>
            {piece.image ? <Link href={`/magazine/${piece.slug}`} tabIndex={-1} aria-hidden="true"><img src={piece.image.url} srcSet={piece.image.srcSet} sizes={piece.image.srcSet ? "(min-width: 768px) 33vw, calc(100vw - 32px)" : undefined} alt="" loading="lazy" decoding="async" width={600} height={400} className="aspect-[3/2] w-full object-cover" style={piece.image.focus ? { objectPosition: piece.image.focus } : undefined} /></Link> : null}
            <p className="mt-3 text-[11px] font-black uppercase tracking-[0.18em] text-[#e3a37f]">{piece.kindLabel}</p>
            <h3 className="mt-1 font-serif text-2xl font-bold leading-tight"><Link href={`/magazine/${piece.slug}`}>{piece.title}</Link></h3>
          </article>)}</div>
        </div>
      </section> : null}

      <section className="container-p14 mt-12 grid gap-8 lg:grid-cols-[1fr_300px]">
        <Newsletter />
        <AdSlot />
      </section>
    </div>
  );
}
