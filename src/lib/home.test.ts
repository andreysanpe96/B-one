import { expect, test } from "vitest";
import { backdrop, DEFAULT_HOME, facesOf, readHome, textOn } from "./home";
import type { Brand, Category } from "./types";

test("lo guardado inválido vuelve al fondo original", () => {
  expect(readHome(null)).toEqual(DEFAULT_HOME);
  expect(readHome({ top: { kind: "foto", a: "red", image: "https://malo.test/x.png" } }).top).toEqual(DEFAULT_HOME.top);
  expect(readHome({ foot: { kind: "liso", a: "#ffffff" } }).foot).toMatchObject({ kind: "liso", a: "#ffffff" });
});
test("el texto cambia según el fondo", () => {
  expect(textOn(DEFAULT_HOME.top).on).toBe("#ffffff");
  expect(textOn({ kind: "liso", a: "#f5c518", b: "#000000", image: null }).on).toBe("#171718");
  expect(textOn({ kind: "rayas", a: "#ffffff", b: "#000000", image: null }).ratio).toBeLessThan(4.5);
  expect(backdrop(DEFAULT_HOME.foot).className).toBe("fondo liso");
});
test("una foto por marca y por categoría, sin repetir si se puede", () => {
  const shot = (category_slug: string, image_path: string | null, featured = false) => ({ brand_id: "b", category_slug, image_path, featured });
  const r = facesOf([{ id: "b", name: "B", slug: "b" } as Brand], ["gorras", "jeans", "medias"].map((s) => ({ id: s, name: s, slug: s }) as Category),
    [shot("gorras", "1"), shot("gorras", "2", true), shot("jeans", "2"), shot("medias", null)]);
  expect(r.brandFaces.map((f) => f.path)).toEqual(["2"]);
  expect(r.categoryFaces.map((f) => [f.id, f.path])).toEqual([["gorras", "1"], ["jeans", "2"]]);
});
