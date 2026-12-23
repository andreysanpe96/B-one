import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Empty, Failed, Loading, Picture, ProductCard } from "../components/ui";
import { anyOf, countBy, FACETS, GENDERS, has, unique, type Facet, type IndexItem, type Selection } from "../lib/facets";
import { CARD, must, supabase } from "../lib/supabase";
import type { Brand, CatalogItem, Category } from "../lib/types";
import { compareSizes, likeTerm, useAsync, useTitle } from "../lib/util";
import { NotFound } from "./NotFound";

const PAGE = 24;
const SORT = {
  nuevos: { label: "Más nuevos", col: "created_at", asc: false },
  menor: { label: "Menor precio", col: "final_price_cop", asc: true },
  mayor: { label: "Mayor precio", col: "final_price_cop", asc: false },
} as const;

type Option = { value: string; label: string; count: number };

/** Grupo plegable de casillas con el número de productos de cada opción. */
function Group({ title, options, selected, onChange }: { title: string; options: Option[]; selected: string[]; onChange: (v: string[]) => void }) {
  const chosen = options.filter((o) => has(selected, o.value));
  return (
    <details open>
      <summary>{title}{chosen.length > 0 && ` (${chosen.length})`}</summary>
      <ul>{options.map((o) => {
        const on = chosen.includes(o);
        return <li key={o.value}><label className={o.count || on ? "check" : "check off"}>
          <input type="checkbox" checked={on} onChange={() => onChange((on ? chosen.filter((c) => c !== o) : [...chosen, o]).map((c) => c.value))} />
          <span>{o.label} ({o.count})</span>
        </label></li>;
      })}</ul>
      <p>
        <button type="button" className="link" aria-label={`Seleccionar todo en ${title}`} onClick={() => onChange(options.map((o) => o.value))}>Seleccionar todo</button> / <button type="button" className="link" aria-label={`Ninguno en ${title}`} onClick={() => onChange([])}>Ninguno</button>
      </p>
    </details>
  );
}

export function Catalog() {
  const { brand: brandParam } = useParams();
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) ?? "";
  const q = get("q");
  const sel = Object.fromEntries(FACETS.map((f) => [f, params.getAll(f).filter(Boolean)])) as Selection;
  if (brandParam) sel.marca = [brandParam];
  const [open, setOpen] = useState(false);
  const sortKey = (get("orden") in SORT ? get("orden") : "nuevos") as keyof typeof SORT;
  const page = Math.min(200, Math.max(1, Math.floor(Number(get("pagina"))) || 1));

  const meta = useAsync(async () => {
    const [brands, categories] = await Promise.all([
      must(supabase.from("brands").select("*").eq("active", true).order("position").order("name")) as Promise<Brand[]>,
      must(supabase.from("categories").select("*").eq("active", true).order("position")) as Promise<Category[]>,
    ]);
    return { brands, categories };
  }, []);

  // Resumen de los productos para armar las opciones y sus cantidades. Alcanza para 1000 productos.
  const index = useAsync(async () => {
    let query = supabase.from("catalog").select("brand_slug,category_slug,gender,variants:product_variants(size,color)")
      .eq("active", true).eq("variants.active", true).gt("variants.stock", 0);
    if (brandParam) query = query.eq("brand_slug", brandParam);
    if (q.trim()) query = query.ilike("search_text", likeTerm(q));
    return await must(query.limit(1000)) as unknown as IndexItem[];
  }, [brandParam, q]);

  const list = useAsync(async () => {
    // Talla y color se buscan en una misma variante con stock: "M" y "Negro" exige que haya M en negro.
    const variant = sel.talla.length + sel.color.length > 0;
    let query = supabase.from("catalog").select(variant ? `${CARD}, match:product_variants!inner(id)` : CARD, { count: "exact" }).eq("active", true);
    if (variant) query = query.eq("match.active", true).gt("match.stock", 0);
    if (sel.marca.length) query = query.in("brand_slug", sel.marca);
    if (sel.categoria.length) query = query.in("category_slug", sel.categoria);
    if (sel.genero.length) query = query.in("gender", sel.genero);
    if (sel.talla.length) query = query.filter("match.size", "ilike(any)", anyOf(sel.talla));
    if (sel.color.length) query = query.filter("match.color", "ilike(any)", anyOf(sel.color));
    if (q.trim()) query = query.ilike("search_text", likeTerm(q));
    const s = SORT[sortKey];
    const { data, error, count } = await query.order(s.col, { ascending: s.asc }).order("id").range((page - 1) * PAGE, page * PAGE - 1);
    if (error) throw error;
    return { items: data as unknown as CatalogItem[], count: count ?? 0 };
  }, [JSON.stringify(sel), q, sortKey, page]);

  const current = meta.data?.brands.find((b) => b.slug === brandParam);
  const picked = meta.data?.categories.filter((c) => sel.categoria.includes(c.slug)) ?? [];
  const section = picked.length > 1 && picked.every((c) => c.accessory) ? "Accesorios"
    : picked.length === 0 && sel.genero.includes("mujer") !== sel.genero.includes("hombre") ? (sel.genero.includes("mujer") ? "Mujer" : "Hombre") : "";
  const title = current?.name ?? (q ? `Resultados para “${q}”` : (sel.categoria.length === 1 && meta.data?.categories.find((c) => c.slug === sel.categoria[0])?.name || section || "Catálogo"));
  useTitle(title);
  if (brandParam && meta.data && !current) return <NotFound />;

  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); if (k !== "pagina") n.delete("pagina"); return n; });
  const pick = (f: Facet, values: string[]) => setParams((p) => { const n = new URLSearchParams(p); n.delete(f); n.delete("pagina"); values.forEach((v) => n.append(f, v)); return n; });
  const clear = () => setParams({});
  const active = FACETS.reduce((n, f) => n + (f === "marca" && brandParam ? 0 : sel[f].length), 0);
  const filtered = active > 0 || !!q;
  const items = index.data ?? [];
  // Solo opciones con productos, más las que ya estén elegidas. El género se muestra siempre completo.
  const options = (f: Facet, all: [string, string][]): Option[] => {
    const counts = countBy(items, sel, f), any = countBy(items, { genero: [], categoria: [], marca: [], talla: [], color: [] }, f);
    return all.filter(([v]) => f === "genero" || any.has(v.toLowerCase()) || has(sel[f], v))
      .map(([value, label]) => ({ value, label, count: counts.get(value.toLowerCase()) ?? 0 }));
  };
  const own = (f: "talla" | "color") => unique([...sel[f].filter((v) => !items.some((p) => p.variants.some((x) => has([f === "talla" ? x.size : x.color], v)))),
    ...items.flatMap((p) => p.variants.map((v) => (f === "talla" ? v.size : v.color)))]).map((v): [string, string] => [v, v]);
  const groups: [Facet, string, [string, string][]][] = !meta.data ? [] : [
    ["genero", "Género", GENDERS],
    ["categoria", "Categoría", meta.data.categories.map((c) => [c.slug, c.name])],
    ...(brandParam ? [] : [["marca", "Marca", meta.data.brands.map((b) => [b.slug, b.name])] as [Facet, string, [string, string][]]]),
    ["talla", "Talla", own("talla").sort((a, b) => compareSizes(a[0], b[0]))],
    ["color", "Color", own("color").filter(([c]) => c !== "Único").sort((a, b) => a[0].localeCompare(b[0], "es"))],
  ];
  const pages = Math.ceil((list.data?.count ?? 0) / PAGE);

  return (
    <div className="page">
      <div className="pagehead">
        {current?.logo_path && <Picture path={current.logo_path} alt="" className="brandlogo" />}
        <div><h1>{title}</h1>{current?.description && <p>{current.description}</p>}</div>
      </div>
      <div className="shop">
      <aside className="facets" aria-label="Filtros">
        <button type="button" className="btn small toggle" aria-expanded={open} aria-controls="filtros" onClick={() => setOpen(!open)}>Filtros{active > 0 && ` (${active})`}</button>
        <div id="filtros" className={open ? "open" : undefined}>
          <div className="facethead"><h2>Filtros</h2>{filtered && <button type="button" className="link" onClick={clear}>Borrar todo</button>}</div>
          {index.error ? <Failed error={index.error} retry={index.reload} /> : meta.data && index.data && groups.map(([f, title, all]) => {
            const o = options(f, all);
            return o.length > 0 && <Group key={f} title={title} options={o} selected={sel[f]} onChange={(v) => pick(f, v)} />;
          })}
          <button type="button" className="btn toggle" onClick={() => { setOpen(false); window.scrollTo({ top: 0 }); }}>Ver productos{list.data && ` (${list.data.count})`}</button>
        </div>
      </aside>
      <div className="results">
      <div className="bar">
        <p className="muted" role="status">{list.data && `${list.data.count} ${list.data.count === 1 ? "producto" : "productos"}`}</p>
        <label><span>Ordenar por</span><select value={sortKey} onChange={(e) => set("orden", e.target.value)}>{Object.entries(SORT).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select></label>
      </div>
      {list.error ? <Failed error={list.error} retry={list.reload} /> : !list.data ? <Loading /> : list.data.items.length === 0
        ? filtered
          ? <Empty title="No hay productos con estos filtros"><p>Quita alguno para ver más productos.</p><button className="btn" onClick={clear}>Borrar todo</button></Empty>
          : <Empty title={current ? `Aún no hay productos de ${current.name}` : "Aún no hay productos en el catálogo"}><p>Los estamos preparando. Vuelve pronto.</p>{current && <Link className="btn" to="/catalogo">Ver el catálogo</Link>}</Empty>
        : <>
            <div className="grid wide">{list.data.items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
            {pages > 1 && <nav className="pager" aria-label="Páginas">
              <button className="btn small" disabled={page <= 1} onClick={() => set("pagina", String(page - 1))}>Anterior</button>
              <span>{page} de {pages}</span>
              <button className="btn small" disabled={page >= pages} onClick={() => set("pagina", String(page + 1))}>Siguiente</button>
            </nav>}
          </>}
      </div>
      </div>
    </div>
  );
}
