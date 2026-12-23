import { cleanCode, validCode } from "./barcode";
import type { Variant } from "./types";
import { compareSizes } from "./util";

export const ONE_SIZE = "Única";
export const NO_COLOR = "Único";
/** Calzado en talla americana, de 5 a 13 con medias. El prefijo la distingue de la europea y de la de jeans. */
export const SHOES = "Zapatos (talla americana)";
export const usSize = (s: string) => (/^\d{1,2}(\.5)?$/.test(s) ? `US ${s}` : s);

export const SIZES: Record<string, string[]> = {
  Ropa: ["XS", "S", "M", "L", "XL", "XXL"],
  [SHOES]: Array.from({ length: 17 }, (_, i) => usSize(String(5 + i / 2))),
  Jeans: ["26", "28", "30", "32", "34", "36", "38", "40", "42"],
  [ONE_SIZE]: [ONE_SIZE],
};
const BY_CATEGORY: Record<string, string> = { zapatos: SHOES, chanclas: SHOES, jeans: "Jeans", gorras: ONE_SIZE, relojes: ONE_SIZE, perfumes: ONE_SIZE, medias: ONE_SIZE };
/** Tipo de talla que se propone según la categoría. */
export const kindFor = (slug = "") => BY_CATEGORY[slug] ?? "Ropa";

export const COLORS: [name: string, hex: string][] = [
  ["Negro", "#171718"], ["Blanco", "#ffffff"], ["Gris", "#8e8e93"], ["Gris oscuro", "#48484a"], ["Beige", "#d9c7a7"], ["Crema", "#f3ead7"],
  ["Café", "#6b4430"], ["Azul", "#1f5fbf"], ["Azul oscuro", "#1b2a4a"], ["Azul claro", "#9cc3e6"], ["Verde", "#2e7d4f"], ["Verde oliva", "#6b6b3a"],
  ["Rojo", "#c62828"], ["Vinotinto", "#6d1a2d"], ["Rosado", "#f2a7bd"], ["Morado", "#6a3d9a"], ["Amarillo", "#f5c518"], ["Mostaza", "#c9952b"],
  ["Naranja", "#ef7d22"], ["Dorado", "#c5a253"], ["Plateado", "#c0c0c5"], ["Multicolor", ""],
];

/** Stock de una talla. `id` y `expected` solo existen si ya estaba guardada. */
export type Cell = { stock: string; barcode?: string; id?: string; expected?: number };
/** Un color del producto con sus tallas marcadas. */
export type Tone = { key: string; color: string; hex: string; ref: string; custom: boolean; cells: Record<string, Cell> };

export const newTone = (): Tone => ({ key: crypto.randomUUID(), color: "", hex: "", ref: "", custom: false, cells: {} });

export function tonesOf(variants: Variant[]): Tone[] {
  const tones = new Map<string, Tone>();
  for (const v of [...variants].sort((a, b) => compareSizes(a.size, b.size))) {
    const color = v.color === NO_COLOR ? "" : v.color;
    const t = tones.get(color) ?? { ...newTone(), color, hex: v.color_hex ?? "", ref: v.color_ref ?? "", custom: color !== "" && !COLORS.some(([c]) => c === color) };
    t.cells[v.size] = { stock: String(v.stock), barcode: v.barcode ?? "", id: v.id, expected: v.stock };
    tones.set(color, t);
  }
  return tones.size ? [...tones.values()] : [newTone()];
}

/** Tallas para mostrar: las del tipo elegido, las agregadas a mano y las que ya están marcadas. */
export const sizesFor = (kind: string, extra: string[], tone: Tone) =>
  [...new Set([...SIZES[kind], ...extra, ...Object.keys(tone.cells)])].sort(compareSizes);

/** Problemas de colores y tallas, en palabras. Vacío = todo bien. */
export function checkTones(tones: Tone[]): string[] {
  const out: string[] = [];
  const names = tones.map((t) => t.color.trim().toLowerCase());
  if (tones.every((t) => Object.keys(t.cells).length === 0)) out.push("Tallas: marca al menos una");
  else tones.forEach((t, i) => { if (Object.keys(t.cells).length === 0) out.push(`Tallas del color ${t.color || i + 1}: marca al menos una o quita el color`); });
  if (tones.some((t) => t.custom && !t.color.trim())) out.push("Nombre del color");
  if (tones.length > 1 && tones.some((t) => !t.custom && !t.color)) out.push("Color: con varios colores, elige uno en cada bloque");
  if (new Set(names).size !== names.length) out.push("Hay un color repetido");
  const refs = tones.map((t) => t.ref.trim().toLowerCase()).filter(Boolean);
  if (new Set(refs).size !== refs.length) out.push("Referencia color: hay una repetida");
  const codes = tones.flatMap((t) => Object.values(t.cells).map((c) => cleanCode(c.barcode ?? ""))).filter(Boolean);
  if (!codes.every(validCode)) out.push("Código de barras: hay uno inválido");
  if (new Set(codes).size !== codes.length) out.push("Código de barras: hay uno repetido");
  if (tones.some((t) => Object.values(t.cells).some((c) => !/^\d{1,6}$/.test(c.stock) || Number(c.stock) > 100000))) out.push("Stock de cada talla marcada");
  return out;
}

/** Referencia final: la del producto y la del color, unidas sin guion (00001NEG). */
export const finalRef = (reference?: string | null, colorRef?: string | null) => [reference, colorRef].map((s) => s?.trim()).filter(Boolean).join("");

export const variantRows = (tones: Tone[]) => tones.flatMap((t) => Object.entries(t.cells).map(([size, c]) => ({
  ...(c.id ? { id: c.id, expected: c.expected } : {}), size, color: t.color.trim() || NO_COLOR, color_hex: t.color.trim() && t.hex ? t.hex : null, color_ref: t.ref.trim(), barcode: cleanCode(c.barcode ?? ""), stock: Number(c.stock),
})));
