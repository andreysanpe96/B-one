import { Link, useParams, useSearchParams } from "react-router-dom";
import { Empty, Failed, Loading, Picture, ProductCard } from "../components/ui";
import { must, supabase } from "../lib/supabase";
import type { Brand, CatalogItem, Category } from "../lib/types";
import { compareSizes, likeTerm, useAsync, useTitle } from "../lib/util";
import { NotFound } from "./NotFound";

const PAGE = 24;
const SORT = {
  nuevos: { label: "Más nuevos", col: "created_at", asc: false },
  menor: { label: "Menor precio", col: "final_price_cop", asc: true },
  mayor: { label: "Mayor precio", col: "final_price_cop", asc: false },
} as const;

export function Catalog() {
  const { brand: brandParam } = useParams();
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) ?? "";
  const brand = brandParam ?? get("marca");
  const [q, category, size] = [get("q"), get("categoria"), get("talla")];
  const sortKey = (get("orden") in SORT ? get("orden") : "nuevos") as keyof typeof SORT;
  const page = Math.min(200, Math.max(1, Math.floor(Number(get("pagina"))) || 1));

  const meta = useAsync(async () => {
    const [brands, categories, sizes] = await Promise.all([
      must(supabase.from("brands").select("*").eq("active", true).order("position").order("name")) as Promise<Brand[]>,
      must(supabase.from("categories").select("*").eq("active", true).order("position")) as Promise<Category[]>,
      must(supabase.from("product_variants").select("size").gt("stock", 0).limit(1000)),
    ]);
    return { brands, categories, sizes: [...new Set(sizes.map((s) => s.size as string))].sort(compareSizes) };
  }, []);

  const list = useAsync(async () => {
    let query = supabase.from("catalog").select("*", { count: "exact" }).eq("active", true);
    if (brand) query = query.eq("brand_slug", brand);
    if (category) query = query.eq("category_slug", category);
    if (size) query = query.contains("sizes", [size]);
    if (q.trim()) query = query.ilike("search_text", likeTerm(q));
    const s = SORT[sortKey];
    const { data, error, count } = await query.order(s.col, { ascending: s.asc }).order("id").range((page - 1) * PAGE, page * PAGE - 1);
    if (error) throw error;
    return { items: data as CatalogItem[], count: count ?? 0 };
  }, [brand, category, size, q, sortKey, page]);

  const current = meta.data?.brands.find((b) => b.slug === brandParam);
  const title = current?.name ?? (q ? `Resultados para “${q}”` : meta.data?.categories.find((c) => c.slug === category)?.name ?? "Catálogo");
  useTitle(title);
  if (brandParam && meta.data && !current) return <NotFound />;

  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); if (k !== "pagina") n.delete("pagina"); return n; });
  const select = (k: string, label: string, value: string, options: [string, string][]) => (
    <label><span>{label}</span><select value={value} onChange={(e) => set(k, e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
  );
  const filtered = !!(q || category || size || (!brandParam && brand));
  const pages = Math.ceil((list.data?.count ?? 0) / PAGE);

  return (
    <div className="page">
      <div className="pagehead">
        {current?.logo_path && <Picture path={current.logo_path} alt="" className="brandlogo" />}
        <div><h1>{title}</h1>{current?.description && <p>{current.description}</p>}</div>
        {list.data && list.data.count > 0 && <p className="muted" role="status">{list.data.count} {list.data.count === 1 ? "producto" : "productos"}</p>}
      </div>
      {meta.data && (
        <div className="filters">
          {select("categoria", "Categoría", category, [["", "Todas"], ...meta.data.categories.map((c): [string, string] => [c.slug, c.name])])}
          {!brandParam && select("marca", "Marca", brand, [["", "Todas"], ...meta.data.brands.map((b): [string, string] => [b.slug, b.name])])}
          {select("talla", "Talla", size, [["", "Todas"], ...meta.data.sizes.map((s): [string, string] => [s, s])])}
          {select("orden", "Orden", sortKey, Object.entries(SORT).map(([k, s]): [string, string] => [k, s.label]))}
          {filtered && <button className="link" onClick={() => setParams({})}>Quitar filtros</button>}
        </div>
      )}
      {list.error ? <Failed error={list.error} retry={list.reload} /> : !list.data ? <Loading /> : list.data.items.length === 0
        ? filtered
          ? <Empty title="No hay productos con estos filtros"><p>Prueba con otra talla o categoría.</p><button className="btn" onClick={() => setParams({})}>Quitar filtros</button></Empty>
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
  );
}
