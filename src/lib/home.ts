import type { CSSProperties } from "react";
import type { Brand, Category } from "./types";

/** Fondo de una parte de la portada: rayas de dos colores, un color liso o una foto oscurecida. */
export type Backdrop = { kind: "rayas" | "liso" | "foto"; a: string; b: string; image: string | null };
export const PARTS = { top: "Arriba, detrás de B'ONE", steps: "Abajo, detrás de “Pides aquí y pagas”", foot: "Pie de página" } as const;
/** Medidas recomendadas de la foto, según el espacio que ocupa cada parte en computador y en celular. */
export const PHOTO_HINTS = {
  top: { size: "2000 × 600 px", tip: "Deja lo importante un poco a la izquierda del centro: en computador, las fotos de las marcas tapan la mitad derecha, y en celular se recortan los lados." },
  steps: { size: "2000 × 800 px", tip: "Deja lo importante en el centro: en celular se recortan los lados." },
  foot: { size: "2000 × 400 px", tip: "Deja lo importante en el centro: en celular se recortan los lados." },
} as const;
export type Part = keyof typeof PARTS;
export type HomeStyle = Record<Part, Backdrop>;

const INK = "#171718", WHITE = "#ffffff";
export const DEFAULT_HOME: HomeStyle = {
  top: { kind: "rayas", a: "#2a2a2b", b: "#333335", image: null },
  steps: { kind: "rayas", a: "#2a2a2b", b: "#333335", image: null },
  foot: { kind: "liso", a: "#2a2a2b", b: "#333335", image: null },
};

/** Lee lo guardado; cualquier valor ausente o inválido vuelve al original. */
export function readHome(raw: unknown): HomeStyle {
  const all = (raw ?? {}) as Record<string, Partial<Backdrop> | undefined>;
  const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
  const one = (p: Part): Backdrop => {
    const x = all[p] ?? {}, d = DEFAULT_HOME[p];
    const image = typeof x.image === "string" && /^portada\/[0-9a-f-]{36}\.(webp|png)$/.test(x.image) ? x.image : null;
    const kind = x.kind === "liso" || x.kind === "rayas" || (x.kind === "foto" && image) ? x.kind : d.kind;
    return { kind, a: hex(x.a, d.a), b: hex(x.b, d.b), image };
  };
  return { top: one("top"), steps: one("steps"), foot: one("foot") };
}

const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .reduce((n, c, i) => n + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), 0);
const contrast = (x: string, y: string) => { const [a, b] = [light(x), light(y)].sort((m, n) => n - m); return (a + 0.05) / (b + 0.05); };

/** Color del texto que mejor se lee sobre el fondo, y qué tanto se lee (4.5 es lo mínimo recomendado). */
export function textOn({ kind, a, b }: Backdrop) {
  if (kind === "foto") return { on: WHITE, off: INK, ratio: 21 };
  const worst = (t: string) => Math.min(...(kind === "rayas" ? [a, b] : [a]).map((c) => contrast(t, c)));
  const [w, k] = [worst(WHITE), worst(INK)];
  return w >= k ? { on: WHITE, off: INK, ratio: w } : { on: INK, off: WHITE, ratio: k };
}

/** Clase y colores para aplicar un fondo. `url` es la dirección de la foto. */
export function backdrop(bg: Backdrop, url?: string): { className: string; style: CSSProperties } {
  const { on, off } = textOn(bg);
  return { className: `fondo ${bg.kind}`, style: { "--a": bg.a, "--b": bg.b, "--on": on, "--off": off, ...(bg.kind === "foto" && url ? { "--foto": `url("${url}")` } : {}) } as CSSProperties };
}

export type Face = { id: string; name: string; to: string; path: string; logo?: string | null };
export type Shot = { brand_id: string; category_slug: string; image_path: string | null; featured: boolean };

/** Fotos de la portada: una por marca y una por categoría, a partir de los productos del más nuevo al más antiguo. */
export function facesOf(brands: Brand[], categories: Category[], shots: Shot[]) {
  const brandFaces = brands.flatMap((b): Face[] => {
    const own = shots.filter((s) => s.brand_id === b.id && s.image_path);
    const path = (own.find((s) => s.featured) ?? own[0])?.image_path;
    return path ? [{ id: b.id, name: b.name, to: `/marca/${b.slug}`, path, logo: b.logo_path }] : [];
  });
  // Si se puede, con una foto que no esté ya entre las marcas.
  const used = new Set(brandFaces.map((f) => f.path));
  const categoryFaces = categories.flatMap((c): Face[] => {
    const own = shots.filter((s) => s.category_slug === c.slug && s.image_path);
    const path = (own.find((s) => !used.has(s.image_path!)) ?? own[0])?.image_path;
    return path ? [{ id: c.id, name: c.name, to: `/catalogo?categoria=${c.slug}`, path }] : [];
  });
  return { brandFaces, categoryFaces };
}
