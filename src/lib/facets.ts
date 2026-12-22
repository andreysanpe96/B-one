/** Filtros del catálogo: qué opciones hay y cuántos productos quedan con cada una. */
export const FACETS = ["genero", "categoria", "marca", "talla", "color"] as const;
export type Facet = (typeof FACETS)[number];
export type Selection = Record<Facet, string[]>;
export type IndexItem = { brand_slug: string; category_slug: string; gender: string | null; variants: { size: string; color: string }[] };

export const GENDERS: [string, string][] = [["hombre", "Hombre"], ["mujer", "Mujer"], ["unisex", "Unisex"]];

const low = (s: string) => s.toLowerCase();
export const has = (list: string[], v: string) => list.some((x) => low(x) === low(v));

/** Quita repetidos sin distinguir mayúsculas ("l" y "L" son la misma talla). */
export const unique = (list: string[]) => [...new Map([...list].sort().reverse().map((v) => [low(v), v])).values()];

/** Productos por opción de un filtro, respetando lo elegido en los demás. Las claves van en minúscula. */
export function countBy(items: IndexItem[], sel: Selection, facet: Facet) {
  const ok = (f: Facet, v: string | null) => f === facet || sel[f].length === 0 || (v !== null && has(sel[f], v));
  const counts = new Map<string, number>();
  for (const p of items) {
    if (!ok("genero", p.gender) || !ok("categoria", p.category_slug) || !ok("marca", p.brand_slug)) continue;
    // Talla y color deben coincidir en la misma variante.
    const variants = p.variants.filter((v) => ok("talla", v.size) && ok("color", v.color));
    if ((sel.talla.length || sel.color.length) && variants.length === 0) continue;
    const values = facet === "genero" ? [p.gender] : facet === "categoria" ? [p.category_slug] : facet === "marca" ? [p.brand_slug]
      : variants.map((v) => (facet === "talla" ? v.size : v.color));
    for (const v of new Set(values.filter((x) => x !== null).map(low))) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return counts;
}

/** Lista para "ilike(any)": comparación exacta sin distinguir mayúsculas, con comodines y comillas escapados. */
export const anyOf = (list: string[]) =>
  `{${list.map((v) => `"${v.replace(/[\\%_*]/g, "\\$&").replace(/[\\"]/g, "\\$&")}"`).join(",")}}`;
