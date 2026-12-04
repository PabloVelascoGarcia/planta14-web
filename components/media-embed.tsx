"use client";
import { useState } from "react";
import { parseEmbed } from "@/lib/media-embed";

// Bloque «Vídeo o audio» del texto (lib/media-embed.ts). Antes de pulsar solo hay un recuadro propio, sin nada de la
// plataforma (ni reproductor, ni miniatura, ni cookies). Al pulsar «Reproducir», se monta el reproductor; en YouTube, el
// modo sin cookies (youtube-nocookie.com).

export function MediaEmbed({ url, title, caption }: { url: string; title: string; caption?: string }) {
  const [playing, setPlaying] = useState(false);
  const embed = parseEmbed(url);
  if (!embed) return null;
  const name = title.trim() || (embed.kind === "video" ? "Vídeo" : "Audio");
  const box = embed.kind === "video" ? { aspectRatio: "16 / 9" } : { height: embed.height };
  return <figure className={`media-embed is-${embed.kind}`} data-media-embed={embed.platform}>
    <div className="media-embed-frame" style={box}>
      {playing
        ? <iframe src={embed.src} title={`${name} (${embed.label})`} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write" allowFullScreen />
        : <button type="button" className="media-embed-start" onClick={() => setPlaying(true)} data-media-embed-play>
            <span className="media-embed-icon" aria-hidden="true">▶</span>
            <span className="media-embed-text">
              <span className="media-embed-title">{name}</span>
              <span className="media-embed-note">{embed.kind === "video" ? "Reproducir vídeo" : "Escuchar"} · {embed.label}. Al pulsar se carga el reproductor de {embed.label}.</span>
            </span>
          </button>}
    </div>
    <figcaption>
      {caption ? <>{caption} </> : null}
      <a href={embed.url} target="_blank" rel="noopener noreferrer" className="media-embed-link">Abrir en {embed.label}</a>
    </figcaption>
  </figure>;
}
