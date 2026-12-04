// Bloque «Vídeo o audio» del texto: un enlace de YouTube, Vimeo, iVoox o Spotify. Lo usan el CMS (para validar el enlace
// al guardar) y la web (para montar el reproductor solo cuando el lector pulsa). Nada de terceros se carga antes.

export type EmbedPlatform = "youtube" | "vimeo" | "ivoox" | "spotify";
export type Embed = {
  platform: EmbedPlatform;
  /** Nombre visible de la plataforma. */
  label: string;
  /** Vídeo (16:9) o audio (altura fija). */
  kind: "video" | "audio";
  /** Dirección del reproductor (iframe), con reproducción automática al pulsar. */
  src: string;
  /** Altura del reproductor de audio, en píxeles. */
  height?: number;
  /** El enlace original, para «Abrir en …». */
  url: string;
};

const LABEL: Record<EmbedPlatform, string> = { youtube: "YouTube", vimeo: "Vimeo", ivoox: "iVoox", spotify: "Spotify" };

/** Segundos de «t=1h2m3s», «t=90» o «start=90». */
function seconds(value: string | null): number {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value);
  const m = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m ? (Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) : 0;
}

/** El reproductor de un enlace admitido, o null si no es de una de las cuatro plataformas (o no se reconoce). */
export function parseEmbed(input: unknown): Embed | null {
  const raw = String(input ?? "").trim();
  if (!raw) return null;
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const path = url.pathname.replace(/\/+$/, "");
  const make = (platform: EmbedPlatform, kind: Embed["kind"], src: string, height?: number): Embed => ({ platform, label: LABEL[platform], kind, src, ...(height ? { height } : {}), url: url.toString() });

  if (host === "youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com") {
    const id = host === "youtu.be" ? path.slice(1)
      : url.searchParams.get("v") ?? path.match(/^\/(?:embed|shorts|live|v)\/([^/]+)/)?.[1] ?? "";
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    const start = seconds(url.searchParams.get("t") ?? url.searchParams.get("start"));
    // Modo sin cookies (youtube-nocookie.com).
    return make("youtube", "video", `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start ? `&start=${start}` : ""}`);
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const m = path.match(/^(?:\/video)?\/(\d{5,12})(?:\/([0-9a-f]{6,20}))?$/) ?? path.match(/\/(\d{5,12})$/);
    if (!m) return null;
    const hash = m[2] ?? url.searchParams.get("h");
    // dnt=1: Vimeo no guarda datos de seguimiento.
    return make("vimeo", "video", `https://player.vimeo.com/video/${m[1]}?autoplay=1&dnt=1${hash && /^[0-9a-f]+$/.test(hash) ? `&h=${hash}` : ""}`);
  }
  if (host === "ivoox.com" || host.endsWith(".ivoox.com")) {
    // Episodio: …-audios-mp3_rf_12345678_1.html (o un reproductor player_ej_12345678_…).
    const id = path.match(/_rf_(\d{4,12})_\d+\.html$/)?.[1] ?? path.match(/player_e[jk]_(\d{4,12})_/)?.[1];
    if (!id) return null;
    return make("ivoox", "audio", `https://www.ivoox.com/player_ej_${id}_6_1.html?c6=ff6600`, 200);
  }
  if (host === "open.spotify.com") {
    const m = path.match(/^(?:\/intl-[a-z-]+)?(?:\/embed)?\/(episode|show|track|album|playlist)\/([A-Za-z0-9]{22})$/);
    if (!m) return null;
    const single = m[1] === "episode" || m[1] === "track";
    return make("spotify", "audio", `https://open.spotify.com/embed/${m[1]}/${m[2]}`, single ? 232 : 352);
  }
  return null;
}

/** Validación del campo «Enlace» del bloque en el CMS. */
export function validateEmbedURL(value: unknown): true | string {
  if (!String(value ?? "").trim()) return "Pega el enlace del vídeo o del audio.";
  return parseEmbed(value) ? true
    : "Usa un enlace de YouTube, Vimeo, iVoox (de un episodio) o Spotify (de un episodio, programa o canción). Cópialo de la barra de direcciones o del botón «Compartir».";
}
