import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("Vercel y Cloudflare publican las mismas cabeceras de seguridad", () => {
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
  const expected = vercel.headers.flatMap((r) => [r.source.replace("(.*)", "*"), ...r.headers.map((h) => `${h.key}: ${h.value}`)]);
  const actual = readFileSync("public/_headers", "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  expect(actual).toEqual(expected);
});
