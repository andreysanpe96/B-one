import { expect, test } from "vitest";
import { joinGuest } from "./guest";

const f = { first: " Ana ", last: "Ruiz", street: "Calle 1 # 2-3", extra: "", postal: "" };
test("une nombre y dirección sin comas sobrantes", () => {
  expect(joinGuest(f)).toEqual({ name: "Ana Ruiz", address: "Calle 1 # 2-3" });
  expect(joinGuest({ ...f, extra: "Apto 301", postal: "050021" }).address).toBe("Calle 1 # 2-3, Apto 301, Código postal 050021");
});
test("con los campos al máximo cabe en los límites de la base de datos", () => {
  const max = joinGuest({ first: "a".repeat(59), last: "b".repeat(60), street: "c".repeat(120), extra: "d".repeat(50), postal: "050021" });
  expect(max.name.length).toBeLessThanOrEqual(120);
  expect(max.address.length).toBeLessThanOrEqual(200);
});
