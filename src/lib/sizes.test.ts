import { expect, test } from "vitest";
import { checkTones, finalRef, kindFor, newTone, SHOES, SIZES, sizesFor, tonesOf, usSize, variantRows } from "./sizes";
import type { Variant } from "./types";

const v = (id: string, size: string, color: string, stock = 1): Variant => ({ id, product_id: "p", size, color, color_hex: "#000000", color_ref: null, barcode: null, stock, active: true });

test("agrupa las tallas guardadas por color y las devuelve con su id", () => {
  const tones = tonesOf([v("1", "L", "Negro", 4), v("2", "S", "Negro"), v("3", "M", "Rojo")]);
  expect(tones.map((t) => [t.color, Object.keys(t.cells)])).toEqual([["Negro", ["S", "L"]], ["Rojo", ["M"]]]);
  expect(variantRows(tones)[1]).toEqual({ id: "1", expected: 4, size: "L", color: "Negro", color_hex: "#000000", color_ref: "", barcode: "", stock: 4 });
});
test("sin color se guarda como Único y sin muestra", () => {
  expect(variantRows([{ ...newTone(), cells: { M: { stock: "3" } } }])).toEqual([{ size: "M", color: "Único", color_hex: null, color_ref: "", barcode: "", stock: 3 }]);
});
test("detecta tallas, stock y colores faltantes o repetidos", () => {
  expect(checkTones([newTone()])[0]).toMatch("marca al menos una");
  const a = { ...newTone(), color: "Negro", cells: { M: { stock: "" } } };
  expect(checkTones([a])).toEqual(["Stock de cada talla marcada"]);
  const ok = { ...a, cells: { M: { stock: "0" } } };
  expect(checkTones([ok])).toEqual([]);
  expect(checkTones([ok, { ...ok, color: "negro " }])).toEqual(["Hay un color repetido"]);
  expect(checkTones([ok, { ...ok, color: "" }])).toEqual(["Color: con varios colores, elige uno en cada bloque"]);
});
test("referencia final por color, sin repetir la del color", () => {
  expect([finalRef("00001", " NEG "), finalRef("00001", ""), finalRef(null, null)]).toEqual(["00001NEG", "00001", ""]);
  const t = (color: string, ref: string) => ({ ...newTone(), color, ref, cells: { M: { stock: "1" } } });
  expect(checkTones([t("Negro", "01"), t("Blanco", "01")])).toEqual(["Referencia color: hay una repetida"]);
  expect(checkTones([t("Negro", ""), t("Blanco", "")])).toEqual([]);
});
test("códigos de barras repetidos o inválidos", () => {
  const t = (...codes: string[]) => ({ ...newTone(), cells: Object.fromEntries(codes.map((barcode, i) => [`T${i}`, { stock: "1", barcode }])) });
  expect(checkTones([t("7701234567897", "7701234567897 ")])).toEqual(["Código de barras: hay uno repetido"]);
  expect(checkTones([t("12", "")])).toEqual(["Código de barras: hay uno inválido"]);
  expect(checkTones([t("", "")])).toEqual([]);
});
test("calzado en talla americana, ordenado y con medias", () => {
  expect(kindFor("zapatos")).toBe(SHOES);
  expect([SIZES[SHOES][0], SIZES[SHOES][1], SIZES[SHOES].at(-1)]).toEqual(["US 5", "US 5.5", "US 13"]);
  expect(sizesFor(SHOES, [], newTone())).toEqual(SIZES[SHOES]);
  expect([usSize("14"), usSize("US 9"), usSize("38.5 EU")]).toEqual(["US 14", "US 9", "38.5 EU"]);
});
test("conserva a la vista tallas guardadas que no son del tipo elegido", () => {
  expect(sizesFor("Ropa", ["3XL"], { ...newTone(), cells: { "38.5": { stock: "1" } } })).toEqual(["XS", "S", "M", "L", "XL", "XXL", "3XL", "38.5"]);
});
