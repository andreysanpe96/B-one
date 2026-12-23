import { expect, test } from "vitest";
import { buildMenu, catalogTitle, currentTab } from "./menu";
import type { Category } from "./types";

const c = (slug: string, name: string, section: Category["section"]): Category => ({ id: slug, slug, name, section, position: 0, active: true, on_home: true, home_products: false });
const cats = [c("camisetas", "Camisetas", "superiores"), c("busos", "Busos", "superiores"), c("jeans", "Jeans", "inferiores"), c("gorras", "Gorras", "accesorios"), c("relojes", "Relojes", "accesorios"), c("otros", "Otros", null)];

test("arma pestañas, grupos sin vacíos y categorías sueltas", () => {
  const m = buildMenu(cats);
  expect(m.map((t) => t.label)).toEqual(["Nuevo", "Hombre", "Mujer", "Gorras", "Accesorios", "Sale"]);
  expect(m[1].groups.map((g) => [g.label, g.links.map((l) => l.label)])).toEqual([["Prendas superiores", ["Ver todo", "Camisetas", "Busos"]], ["Prendas inferiores", ["Jeans"]]]);
  expect(m[1].links.map((l) => l.label)).toEqual(["Otros", "Ver todo hombre"]);
  expect(m[2].groups[0].links[1].to).toBe("/catalogo?genero=mujer&genero=unisex&categoria=camisetas");
});
test("marcas va antes de sale y solo si hay marcas", () => {
  const m = buildMenu(cats, [{ name: "Diesel", slug: "diesel" }]);
  expect(m.slice(-2).map((t) => t.label)).toEqual(["Marcas", "Sale"]);
  expect(m.at(-2)!.links).toEqual([{ label: "Diesel", to: "/marca/diesel" }]);
  expect(currentTab("/marca/diesel", "", cats)).toBe("marcas");
});
test("título y pestaña actual", () => {
  const at = (s: string) => [catalogTitle(s, cats), currentTab("/catalogo", s, cats)];
  expect(at("?genero=hombre&genero=unisex&categoria=camisetas")).toEqual(["Camisetas para hombre", "hombre"]);
  expect(at("?genero=mujer&genero=unisex&categoria=camisetas&categoria=busos")).toEqual(["Prendas superiores para mujer", "mujer"]);
  expect(at("?categoria=gorras&categoria=relojes")).toEqual(["Accesorios", "accesorios"]);
  expect(at("?categoria=gorras")).toEqual(["Gorras", "gorras"]);
  expect(at("?oferta=1")).toEqual(["Sale", "sale"]);
  expect(at("?orden=nuevos")).toEqual(["Nuevo", "nuevo"]);
  expect(at("")).toEqual(["Catálogo", undefined]);
});
