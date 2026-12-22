import { expect, test } from "vitest";
import { anyOf, countBy, unique, type IndexItem, type Selection } from "./facets";

const none: Selection = { genero: [], categoria: [], marca: [], talla: [], color: [] };
const items: IndexItem[] = [
  { brand_slug: "a", category_slug: "gorras", gender: "hombre", variants: [{ size: "l", color: "Negro" }, { size: "M", color: "Azul" }] },
  { brand_slug: "b", category_slug: "gorras", gender: null, variants: [{ size: "L", color: "Azul" }] },
  { brand_slug: "b", category_slug: "jeans", gender: "mujer", variants: [] },
];
const counts = (sel: Partial<Selection>, f: Parameters<typeof countBy>[2]) => Object.fromEntries(countBy(items, { ...none, ...sel }, f));

test("cuenta cada opción sin aplicar su propio filtro", () => {
  expect(counts({}, "marca")).toEqual({ a: 1, b: 2 });
  expect(counts({ marca: ["a"] }, "marca")).toEqual({ a: 1, b: 2 });
  expect(counts({ marca: ["a"] }, "categoria")).toEqual({ gorras: 1 });
  expect(counts({ genero: ["hombre", "mujer"] }, "marca")).toEqual({ a: 1, b: 1 });
});
test("talla y color coinciden en la misma variante", () => {
  expect(counts({ talla: ["L"] }, "color")).toEqual({ negro: 1, azul: 1 });
  expect(counts({ talla: ["M"], color: ["Negro"] }, "marca")).toEqual({});
});
test("une tallas que solo cambian en mayúsculas", () => expect(unique(["l", "L", "M"]).sort()).toEqual(["L", "M"].sort()));
test("escapa comodines y comillas", () => expect(anyOf(["Azul claro", 'a"%'])).toBe('{"Azul claro","a\\"\\\\%"}'));
