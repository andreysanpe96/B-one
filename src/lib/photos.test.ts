import { expect, test } from "vitest";
import { firstColor, photosFor } from "./photos";

const shot = (path: string, color: string | null, position: number) => ({ path, color, position });
const images = [shot("general", null, 3), shot("negro", "Negro", 1), shot("blanco", "Blanco", 2)];
const paths = (color?: string, list = images) => photosFor(list, color).map((i) => i.path);
const v = (color: string, stock: number) => ({ color, stock, active: true });

test("muestra primero las fotos del color y luego las generales", () => {
  expect(paths("Blanco")).toEqual(["blanco", "general"]);
  expect(paths("Rojo")).toEqual(["general"]);
});
test("sin fotos propias ni generales muestra todas", () => {
  expect(paths("Rojo", images.slice(1))).toEqual(["negro", "blanco"]);
});
test("abre en el color de la foto principal si tiene stock", () => {
  expect(firstColor(images, [v("Blanco", 1), v("Negro", 1)])).toBe("Negro");
  expect(firstColor(images, [v("Blanco", 1), v("Negro", 0)])).toBe("Blanco");
  expect(firstColor([], [])).toBe("");
});
