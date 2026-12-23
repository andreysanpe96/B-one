import { expect, test } from "vitest";
import { citiesOf, DEPARTMENTS } from "./cities";

test("cada departamento trae sus municipios, sin repetir y dentro del límite de la base de datos", () => {
  expect(DEPARTMENTS).toHaveLength(33);
  expect(DEPARTMENTS.flatMap(citiesOf)).toHaveLength(1122);
  for (const d of DEPARTMENTS) {
    const c = citiesOf(d);
    expect(new Set(c).size, d).toBe(c.length);
    expect(c.every((x) => x.length >= 2 && x.length <= 80), d).toBe(true);
  }
  expect(citiesOf("Antioquia")).toContain("Medellín");
  expect(citiesOf("Valle del Cauca")).toContain("Cali");
  expect(citiesOf("Bogotá D.C.")).toEqual(["Bogotá D.C."]);
  expect(citiesOf("")).toEqual([]);
});
