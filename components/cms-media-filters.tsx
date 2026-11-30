"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

// Filtros rápidos de la biblioteca de Imágenes (encima de la lista): tipo de imagen, tipo de derechos y «sin usar en
// ninguna publicación». Escriben el filtro en la dirección (where[and][…]), como los filtros de Payload, y se combinan
// con la búsqueda. «Sin usar» = sin ninguna publicación publicada que la use (las de borradores cuentan como sin usar).
const KINDS = [["", "Todos los tipos"], ["foto", "Fotografía"], ["grafico", "Cartel o gráfico"], ["ia", "Ilustración generada con IA"]];
const RIGHTS = [["", "Todos los derechos"], ["propia", "Propia"], ["licencia", "Con licencia"], ["autorización", "Cedida con autorización"], ["institucional", "Institucional"], ["difusion", "Material de difusión"]];

type Filters = { imageKind: string; rightsType: string; unused: boolean };

function read(params: URLSearchParams): Filters {
  const out: Filters = { imageKind: "", rightsType: "", unused: false };
  for (const [key, value] of params) {
    const m = /^where\[and\]\[\d+\]\[(imageKind|rightsType|publishedUses)\]\[equals\]$/.exec(key);
    if (!m) continue;
    if (m[1] === "publishedUses") out.unused = value === "0"; else out[m[1] as "imageKind" | "rightsType"] = value;
  }
  return out;
}

export function MediaFilters() {
  const params = useSearchParams(), router = useRouter(), pathname = usePathname();
  const current = read(new URLSearchParams(params.toString()));
  // Se parte siempre de la dirección actual (no de la de este pintado): cambios seguidos no se pisan entre sí.
  const apply = (patch: Partial<Filters>) => {
    const now = new URLSearchParams(window.location.search);
    const next = { ...read(now), ...patch };
    const q = new URLSearchParams();
    for (const [key, value] of now) if (!key.startsWith("where[") && key !== "page") q.append(key, value);
    const conditions: [string, string][] = [];
    if (next.imageKind) conditions.push(["imageKind", next.imageKind]);
    if (next.rightsType) conditions.push(["rightsType", next.rightsType]);
    if (next.unused) conditions.push(["publishedUses", "0"]);
    conditions.forEach(([field, value], i) => q.set(`where[and][${i}][${field}][equals]`, value));
    router.replace(`${pathname}${q.toString() ? `?${q}` : ""}`);
  };
  const select = { minHeight: 40, padding: "0 10px", border: "1px solid var(--theme-elevation-150)", borderRadius: 4, background: "var(--theme-input-bg)", color: "var(--theme-text)" };
  return <div data-media-filters style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", margin: "0 0 16px" }}>
    <p style={{ flexBasis: "100%", margin: 0, opacity: 0.75 }}>El buscador encuentra por texto alternativo, autoría o crédito y titular de los derechos.</p>
    <label style={{ display: "flex", gap: 6, alignItems: "center" }}>Tipo
      <select value={current.imageKind} onChange={e => apply({ imageKind: e.target.value })} data-media-filter="imageKind" style={select}>
        {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label style={{ display: "flex", gap: 6, alignItems: "center" }}>Derechos
      <select value={current.rightsType} onChange={e => apply({ rightsType: e.target.value })} data-media-filter="rightsType" style={select}>
        {RIGHTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label style={{ display: "flex", gap: 6, alignItems: "center", minHeight: 40 }}>
      <input type="checkbox" checked={current.unused} onChange={e => apply({ unused: e.target.checked })} data-media-filter="unused" /> Sin usar en ninguna publicación</label>
  </div>;
}
