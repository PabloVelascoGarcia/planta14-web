"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * «Ver en grande»: carteles, gráficos y cualquier imagen con «Mostrar entera». Al pulsar la imagen se abre completa en
 * una capa sobre la página (<dialog> modal: el foco queda dentro y vuelve a la imagen al cerrar). Se cierra con la X,
 * con Escape o pulsando fuera de la imagen. En el móvil ocupa la pantalla y se puede ampliar con los dedos.
 */
export function ImageZoom({ src, srcSet, alt, children, className }: { src: string; srcSet?: string; alt: string; children: ReactNode; className?: string }) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onClose = () => { document.body.style.overflow = ""; trigger.current?.focus(); };
    d.addEventListener("close", onClose);
    return () => d.removeEventListener("close", onClose);
  }, []);
  const open = () => { dialog.current?.showModal(); document.body.style.overflow = "hidden"; };
  return <>
    <button type="button" ref={trigger} onClick={open} className={`image-zoom-trigger ${className ?? ""}`} aria-label={`Ver en grande: ${alt}`} aria-haspopup="dialog" data-image-zoom>
      {children}
      <span className="image-zoom-hint" aria-hidden="true">Ver en grande</span>
    </button>
    <dialog ref={dialog} className="image-zoom" aria-label={`Imagen en grande: ${alt}`} data-image-zoom-dialog
      onClick={event => { if (event.target === event.currentTarget || (event.target as HTMLElement).classList.contains("image-zoom-stage")) dialog.current?.close(); }}>
      <button type="button" className="image-zoom-close" onClick={() => dialog.current?.close()} aria-label="Cerrar" autoFocus data-image-zoom-close>×</button>
      <div className="image-zoom-stage">
        <img src={src} srcSet={srcSet} sizes="100vw" alt={alt} loading="lazy" decoding="async" />
      </div>
    </dialog>
  </>;
}
