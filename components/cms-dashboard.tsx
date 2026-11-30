import type { Payload } from "payload";
import { Inbox } from "./cms-inbox";

type DashboardUser = { id: number | string; role?: string | null; name?: string | null; collection?: string };
const card = { display: "block", padding: "16px 18px", border: "1px solid var(--theme-elevation-150)", borderRadius: 6, textDecoration: "none", color: "inherit", background: "var(--theme-elevation-0)" } as const;
const count = { fontSize: 28, fontWeight: 800, lineHeight: 1.1, display: "block" } as const;

/** Inicio del CMS (antes del listado de colecciones): accesos directos para la redacción, según el rol. */
export async function CmsDashboard({ payload, user }: { payload: Payload; user?: DashboardUser | null }) {
  if (!user || user.collection !== "users" || !["admin", "editor"].includes(String(user.role))) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
  // DNI y teléfono de las cartas: se borran a los 24 meses (también con npm run cms:cartas:caducar).
  await (await import("@/cms/letters")).eraseExpiredPersonalData(payload).catch(() => 0);
  // Arranca (una vez por proceso) el temporizador del resumen diario de las 8:00.
  (await import("@/cms/newsroom")).ensureDigestTicker();
  const [drafts, publishedToday, unreviewed] = await Promise.all([
    payload.count({ collection: "articles", overrideAccess: true, where: { and: [{ _status: { equals: "draft" } }, { createdBy: { equals: user.id } }] } }),
    payload.count({ collection: "articles", overrideAccess: true, where: { and: [{ _status: { equals: "published" } }, { date: { equals: today } }] } }),
    // Pendiente de revisar: lo que requiere intervención (bandeja compartida); la cifra es la de tus concejos.
    (async () => {
      const { townsWithResponsibles, inboxTownsFor, pendingInbox } = await import("@/cms/newsroom");
      const covered = inboxTownsFor(await townsWithResponsibles(payload), Number(user.id)).map(t => t.id);
      return payload.count({ collection: "notifications", overrideAccess: true, where: { and: [pendingInbox, { town: { in: covered.concat(0) } }] } });
    })(),
  ]);
  // Fuentes externas de «Útil» que llevan más de 24 horas fallando: aviso solo para la administración.
  const failing = user.role === "admin" ? await (async () => {
    const { failingSources, failingSourceLine } = await import("@/lib/util-sources");
    return (await failingSources().catch(() => [])).map(s => ({ ...s, line: failingSourceLine(s) }));
  })() : [];
  const list = "/cms/collections/articles";
  const links: { href: string; title: string; text: string; value?: number; id: string }[] = [
    { id: "nueva", href: `${list}/create`, title: "Nueva noticia", text: "Escribe y publica, o guarda como borrador." },
    { id: "borradores", href: `${list}?where[and][0][_status][equals]=draft&where[and][1][createdBy][equals]=${user.id}`, title: "Mis borradores", text: "Noticias que has creado y aún no están publicadas.", value: drafts.totalDocs },
    { id: "hoy", href: `${list}?where[and][0][_status][equals]=published&where[and][1][date][equals]=${today}`, title: "Publicadas hoy", text: `Noticias publicadas con fecha de hoy (${today.split("-").reverse().join("/")}).`, value: publishedToday.totalDocs },
    { id: "pendientes", href: "/cms/bandeja", title: "Pendiente de revisar", text: "Fiestas enviadas, sugerencias y cartas de tus concejos que esperan una decisión. Se resuelven en un clic.", value: unreviewed.totalDocs },
    { id: "ayuda", href: "/cms/ayuda", title: "Ayuda", text: "El manual de la redacción, con capturas, buscador y descarga en PDF." },
  ];
  if (user.role === "admin") links.push(
    { id: "estadisticas", href: "/cms/estadisticas", title: "Estadísticas", text: "Visitas por día, páginas más vistas y procedencia, con CSV y PDF mensuales." },
    { id: "espacios", href: "/cms/collections/municipal-spaces", title: "Espacios municipales", text: "Estado, contacto e identidad visual (foto, lema, escudo y colores)." },
    { id: "usuarios", href: "/cms/collections/users", title: "Usuarios", text: "Cuentas de la redacción y de los ayuntamientos." },
    { id: "motivos", href: "/cms/globals/newsroom-settings", title: "Motivos de rechazo", text: "La lista que elige la redacción al rechazar algo en «Pendiente de revisar»." },
  );
  return <section data-cms-dashboard={user.role} style={{ marginBottom: 32 }}>
    <h2 style={{ margin: "0 0 4px" }}>Hola{user.name ? `, ${user.name}` : ""}</h2>
    <p style={{ margin: "0 0 16px", opacity: 0.75 }}>Accesos directos de Planta 14.</p>
    {failing.length ? <div role="alert" data-failing-sources style={{ margin: "0 0 16px", padding: "12px 16px", border: "1px solid var(--theme-error-500)", borderRadius: 6, background: "var(--theme-error-50)" }}>
      <strong>Fuentes externas de «Útil» que llevan más de 24 horas fallando</strong>
      <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{failing.map(s => <li key={s.key} data-failing-source={s.key}>{s.line}</li>)}</ul>
      <p style={{ margin: "6px 0 0", fontSize: 13, opacity: 0.8 }}>La web sigue enseñando el último dato bueno o un aviso. {failing.some(s => s.keyProblem) ? "Para la clave de AEMET, pide una nueva en opendata.aemet.es y cámbiala en el servidor (AEMET_API_KEY). " : ""}Solo lo ve la administración.</p>
    </div> : null}
    <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
      {links.map(link => <a key={link.id} href={link.href} style={card} data-dashboard-link={link.id}>
        {link.value !== undefined ? <span style={count}>{link.value}</span> : null}
        <strong style={{ display: "block", marginTop: link.value !== undefined ? 4 : 0 }}>{link.title}</strong>
        <span style={{ display: "block", marginTop: 4, fontSize: 13, opacity: 0.75 }}>{link.text}</span>
      </a>)}
    </div>
    <Inbox payload={payload} user={user} compact />
  </section>;
}
