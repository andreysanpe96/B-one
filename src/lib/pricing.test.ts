import { expect, test } from "vitest";
import { maxUnits, unitPrice, wholesaleOf } from "./pricing";

const p = { final_price_cop: 80000, wholesale_price_cop: 70000, wholesale_min: 6 };
test("aplica el precio al por mayor desde el mínimo", () => {
  expect(unitPrice(p, 5)).toBe(80000);
  expect(unitPrice(p, 6)).toBe(70000);
});
test("nunca cobra más que el precio con descuento", () => {
  expect(wholesaleOf({ ...p, final_price_cop: 65000 })).toBeNull();
  expect(unitPrice({ ...p, final_price_cop: 65000 }, 20)).toBe(65000);
});
test("sin precio al por mayor se mantiene el tope de 10", () => {
  const plain = { final_price_cop: 80000, wholesale_price_cop: null, wholesale_min: null };
  expect([unitPrice(plain, 50), maxUnits(plain), maxUnits(p)]).toEqual([80000, 10, 500]);
});
