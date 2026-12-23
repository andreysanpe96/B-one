import type { Brand, Category } from "./types";

/** Grupos del menú, en orden. Se asignan en Administrar > Categorías. */
export const SECTIONS = { superiores: "Prendas superiores", inferiores: "Prendas inferiores", deportiva: "Ropa deportiva", calzado: "Calzado", accesorios: "Accesorios" } as const;
export type Section = keyof typeof SECTIONS;

export type MenuLink = { label: string; to: string };
export type MenuGroup = { label: string; links: MenuLink[] };
/** Pestaña: enlace directo (`to`) o desplegable con grupos y enlaces sueltos. */
export type MenuTab = { id: string; label: string; to?: string; groups: MenuGroup[]; links: MenuLink[] };

export function catalogUrl(categories: string[], gender?: string) {
  const q = new URLSearchParams();
  if (gender) { q.append("genero", gender); q.append("genero", "unisex"); }
  categories.forEach((c) => q.append("categoria", c));
  return `/catalogo?${q}`;
}

export function buildMenu(categories: Category[], brands: Pick<Brand, "name" | "slug">[] = []): MenuTab[] {
  const list = (cs: Category[], gender?: string): MenuLink[] => [
    ...(cs.length > 1 ? [{ label: "Ver todo", to: catalogUrl(cs.map((c) => c.slug), gender) }] : []),
    ...cs.map((c) => ({ label: c.name, to: catalogUrl([c.slug], gender) })),
  ];
  const by = (s: Section | null) => categories.filter((c) => c.section === s);
  const person = (gender: string, label: string): MenuTab => ({
    id: gender, label,
    groups: (Object.keys(SECTIONS) as Section[]).filter((s) => s !== "accesorios" && by(s).length > 0).map((s) => ({ label: SECTIONS[s], links: list(by(s), gender) })),
    links: [...by(null).map((c) => ({ label: c.name, to: catalogUrl([c.slug], gender) })), { label: `Ver todo ${label.toLowerCase()}`, to: catalogUrl([], gender) }],
  });
  const accessories = by("accesorios");
  return [
    { id: "nuevo", label: "Nuevo", to: "/catalogo?orden=nuevos", groups: [], links: [] },
    person("hombre", "Hombre"),
    person("mujer", "Mujer"),
    ...(categories.some((c) => c.slug === "gorras") ? [{ id: "gorras", label: "Gorras", to: catalogUrl(["gorras"]), groups: [], links: [] }] : []),
    ...(accessories.length ? [{ id: "accesorios", label: "Accesorios", groups: [], links: list(accessories) }] : []),
    ...(brands.length ? [{ id: "marcas", label: "Marcas", groups: [], links: brands.map((b) => ({ label: b.name, to: `/marca/${b.slug}` })) }] : []),
    { id: "sale", label: "Sale", to: "/catalogo?oferta=1", groups: [], links: [] },
  ];
}

/** Pestaña que corresponde a la página actual, para subrayarla. */
export function currentTab(pathname: string, search: string, categories: Category[]): string | undefined {
  if (pathname.startsWith("/marca/")) return "marcas";
  if (pathname !== "/catalogo") return undefined;
  const q = new URLSearchParams(search), genders = q.getAll("genero"), cats = q.getAll("categoria");
  if (q.get("oferta")) return "sale";
  if (genders.includes("hombre") !== genders.includes("mujer")) return genders.includes("hombre") ? "hombre" : "mujer";
  if (cats.length === 1 && cats[0] === "gorras") return "gorras";
  if (cats.length && cats.every((s) => categories.find((c) => c.slug === s)?.section === "accesorios")) return "accesorios";
  return [...q.keys()].join() === "orden" && q.get("orden") === "nuevos" ? "nuevo" : undefined;
}

/** Título del catálogo según lo elegido: "Camisetas para hombre", "Calzado", "Sale"… */
export function catalogTitle(search: string, categories: Category[]): string {
  const q = new URLSearchParams(search), genders = q.getAll("genero"), slugs = q.getAll("categoria");
  const picked = categories.filter((c) => slugs.includes(c.slug));
  const section = picked[0]?.section;
  const what = picked.length === 1 ? picked[0].name : section && picked.every((c) => c.section === section) ? SECTIONS[section] : "";
  const who = genders.includes("hombre") === genders.includes("mujer") ? "" : genders.includes("hombre") ? "Hombre" : "Mujer";
  const title = what && who ? `${what} para ${who.toLowerCase()}` : what || who;
  if (q.get("oferta")) return title ? `Sale: ${title.toLowerCase()}` : "Sale";
  return title || (currentTab("/catalogo", search, categories) === "nuevo" ? "Nuevo" : "Catálogo");
}
