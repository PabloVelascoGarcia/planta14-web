"use client";
import NextLink from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * Enlace de la web (next/link) que solo pre-carga la página de destino cuando el lector muestra intención: al pasar el
 * ratón, tocarlo o llegar a él con el teclado. Con las páginas ya hechas (caché), Next pre-cargaría por completo cada
 * página enlazada que entra en pantalla: unas 60 peticiones por visita que no hacen falta y cargan el servidor.
 * Un `prefetch` explícito se respeta.
 */
export default function Link({ prefetch, onMouseEnter, onTouchStart, onFocus, ...props }: ComponentProps<typeof NextLink>) {
  const [intent, setIntent] = useState(false);
  return <NextLink {...props} prefetch={prefetch !== undefined ? prefetch : intent ? null : false}
    onMouseEnter={event => { setIntent(true); onMouseEnter?.(event); }}
    onTouchStart={event => { setIntent(true); onTouchStart?.(event); }}
    onFocus={event => { setIntent(true); onFocus?.(event); }} />;
}
