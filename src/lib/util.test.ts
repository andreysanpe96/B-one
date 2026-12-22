import { expect, test } from "vitest";
import { compareSizes, likeTerm, safePath, shippingFor, slugify, waLink } from "./util";

test("slug sin tildes ni símbolos", () => expect(slugify("  Camiseta Ñandú & Co. ")).toBe("camiseta-nandu-co"));
test("la búsqueda escapa comodines", () => expect(likeTerm("50%_Á")).toBe("%50\\%\\_a%"));
test("no permite redirecciones externas", () => {
  for (const p of ["//evil.com", "https://evil.com", "/\\evil.com", "javascript:alert(1)", null]) expect(safePath(p)).toBe("/");
  expect(safePath("/checkout")).toBe("/checkout");
});
test("envío: fijo, gratis desde un monto o por confirmar", () => {
  expect(shippingFor(50000, { shipping_fee_cop: 12000, free_shipping_from_cop: 200000 })).toBe(12000);
  expect(shippingFor(200000, { shipping_fee_cop: 12000, free_shipping_from_cop: 200000 })).toBe(0);
  expect(shippingFor(50000, { shipping_fee_cop: null, free_shipping_from_cop: null })).toBeNull();
});
test("ordena tallas", () => {
  expect(["XL", "S", "M"].sort(compareSizes)).toEqual(["S", "M", "XL"]);
  expect(["40", "9", "38"].sort(compareSizes)).toEqual(["9", "38", "40"]);
});
test("enlace de WhatsApp codificado", () => expect(waLink("+57 300", "a&b")).toBe("https://wa.me/57300?text=a%26b"));

test("ordena tallas mezcladas: letras, números y talla única", () => {
  expect(["40", "L", "Única", "XS", "38.5", "M", "38"].sort(compareSizes)).toEqual(["XS", "M", "L", "38", "38.5", "40", "Única"]);
});
