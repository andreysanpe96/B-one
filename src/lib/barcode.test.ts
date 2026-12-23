import { expect, test } from "vitest";
import { cleanCode, validCode } from "./barcode";

test("limpia espacios e iguala UPC y EAN", () => {
  expect(cleanCode(" 0123456789012\n")).toBe("123456789012");
  expect(cleanCode("7701234567897")).toBe("7701234567897");
  expect(cleanCode("0012345")).toBe("0012345");
});
test("rechaza códigos cortos o con símbolos raros", () => {
  expect([validCode("770"), validCode("ABC-123"), validCode("a<b>c"), validCode("")]).toEqual([false, true, false, false]);
});
