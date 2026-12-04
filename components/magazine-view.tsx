import Link from "@/components/link";
import { RichText } from "@/components/rich-text";
import { AI_LABEL, AiBadge, creditPrefix } from "@/components/article-image";
import type { MagazineImage, MagazinePiece, MagazineSettings } from "@/lib/magazine-content";

// Magazine (/magazine): aspecto de revista, distinto del periódico. Fondo carbón, tipografía grande, fotos a todo el
// ancho y una columna de lectura cómoda. Estilos en app/(frontend)/magazine/magazine.css.

const dateFormat = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" });
const published = (iso: string | null) => iso ? dateFormat.format(new Date(iso)) : "";
const wideSizes = "100vw";
const cardSizes = "(min-width: 900px) 46vw, 100vw";

function Photo({ image, sizes, priority = false, className }: { image: MagazineImage; sizes: string; priority?: boolean; className?: string }) {
  const img = <img src={image.url} srcSet={image.srcSet} sizes={image.srcSet ? sizes : undefined} alt={image.alt} width={image.width ?? 1600} height={image.height ?? 1000}
    loading={priority ? undefined : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" className={className}
    style={image.focus ? { objectPosition: image.focus } : undefined} />;
  return image.ai ? <span className="ai-image mz-ai" data-ai-image>{img}<AiBadge /></span> : img;
}

function Credit({ image, caption }: { image: MagazineImage; caption?: string }) {
  return <>{caption ? <span className="mz-caption">{caption}</span> : null}{image.ai ? <> <strong data-ai-caption>{AI_LABEL}.</strong></> : null}
    {image.credit ? <> <span>{creditPrefix(image, "Fotografía")}: {image.credit}</span></> : null}</>;
}

export function MagazineMasthead({ settings, home = false }: { settings: MagazineSettings; home?: boolean }) {
  return <nav className="mz-nav" aria-label={`Navegación de ${settings.name}`}>
    <Link href="/magazine" className="mz-brand" {...(home ? { "aria-current": "page" as const } : {})}>{settings.name}<span>Planta 14</span></Link>
    <Link href="/" className="mz-out">Planta 14 · Portada <span aria-hidden="true">↗</span></Link>
  </nav>;
}

export function MagazineFooter({ settings }: { settings: MagazineSettings }) {
  return <footer className="mz-footer">
    <Link href="/magazine" className="mz-footer-brand">{settings.name}</Link>
    {settings.tagline ? <p>{settings.tagline}</p> : null}
    <div><Link href="/">Portada de Planta 14 ↗</Link><Link href="/principios">Principios editoriales ↗</Link><Link href="/contacto">Contacto ↗</Link></div>
  </footer>;
}

function Byline({ piece }: { piece: MagazinePiece }) {
  return <p className="mz-byline">
    {piece.author.slug ? <Link href={`/autor/${piece.author.slug}`}>{piece.author.name}</Link> : <span>{piece.author.name}</span>}
    {piece.publishedAt ? <time dateTime={piece.publishedAt}>{published(piece.publishedAt)}</time> : null}
  </p>;
}

/** Portada del magazine: la última pieza en grande, a toda pantalla, y debajo las demás. */
export function MagazineHome({ settings, pieces, preview = false }: { settings: MagazineSettings; pieces: MagazinePiece[]; preview?: boolean }) {
  const [lead, ...rest] = pieces;
  const href = (piece: MagazinePiece) => preview ? `/vista-previa/magazine/${piece.id}` : `/magazine/${piece.slug}`;
  return <div className="magazine" data-magazine="home">
    <header className={`mz-cover${lead?.image ? "" : " is-plain"}`}>
      {lead?.image ? <Photo image={lead.image} sizes={wideSizes} priority className="mz-cover-photo" /> : null}
      <div className="mz-cover-shade" aria-hidden="true" />
      <MagazineMasthead settings={settings} home />
      <div className="mz-cover-copy">
        <p className="mz-label">{settings.tagline || settings.name}</p>
        {lead ? <>
          <p className="mz-kind">{lead.kindLabel}</p>
          <h1><Link href={href(lead)}>{lead.title}</Link></h1>
          <p className="mz-standfirst">{lead.excerpt}</p>
          <Byline piece={lead} />
        </> : <h1>{settings.name}</h1>}
      </div>
    </header>
    {lead?.image && (lead.image.credit || lead.image.ai) ? <p className="mz-cover-credit"><Credit image={lead.image} /></p> : null}
    {rest.length ? <section className="mz-latest" aria-labelledby="mz-latest-title">
      <h2 id="mz-latest-title" className="mz-section-title">Últimas piezas</h2>
      <div className="mz-grid">
        {rest.map(piece => <article key={piece.id} className="mz-card" data-magazine-piece={piece.slug}>
          {piece.image ? <Link href={href(piece)} className="mz-card-photo" tabIndex={-1} aria-hidden="true"><Photo image={piece.image} sizes={cardSizes} /></Link> : null}
          <p className="mz-kind">{piece.kindLabel}</p>
          <h3><Link href={href(piece)}>{piece.title}</Link></h3>
          <p className="mz-card-excerpt">{piece.excerpt}</p>
          <Byline piece={piece} />
        </article>)}
      </div>
    </section> : null}
    {!pieces.length ? <p className="mz-empty">Todavía no hay piezas publicadas.</p> : null}
    <MagazineFooter settings={settings} />
  </div>;
}

/** Una pieza del magazine: título grande, foto a todo el ancho y texto en una columna cómoda. */
export function MagazinePieceView({ settings, piece, more = [] }: { settings: MagazineSettings; piece: MagazinePiece; more?: MagazinePiece[] }) {
  return <div className="magazine" data-magazine="piece">
    <div className="mz-bar"><MagazineMasthead settings={settings} /></div>
    <article className="mz-piece">
      <header className="mz-piece-head">
        <p className="mz-kind">{piece.kindLabel}</p>
        <h1>{piece.title}</h1>
        <p className="mz-standfirst">{piece.excerpt}</p>
        <Byline piece={piece} />
      </header>
      {piece.image ? <figure className="mz-wide">
        <Photo image={piece.image} sizes={wideSizes} priority className="mz-wide-photo" />
        <figcaption><Credit image={piece.image} caption={piece.imageCaption} /></figcaption>
      </figure> : null}
      <div className="mz-body" data-magazine-body>
        {piece.body ? <RichText value={piece.body} /> : null}
      </div>
    </article>
    {more.length ? <section className="mz-latest" aria-labelledby="mz-more-title">
      <h2 id="mz-more-title" className="mz-section-title">Más en {settings.name}</h2>
      <div className="mz-grid">
        {more.map(other => <article key={other.id} className="mz-card">
          {other.image ? <Link href={`/magazine/${other.slug}`} className="mz-card-photo" tabIndex={-1} aria-hidden="true"><Photo image={other.image} sizes={cardSizes} /></Link> : null}
          <p className="mz-kind">{other.kindLabel}</p>
          <h3><Link href={`/magazine/${other.slug}`}>{other.title}</Link></h3>
          <Byline piece={other} />
        </article>)}
      </div>
    </section> : null}
    <MagazineFooter settings={settings} />
  </div>;
}
