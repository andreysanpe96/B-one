import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Empty, Failed, Loading, Picture } from "../../components/ui";
import { must, supabase } from "../../lib/supabase";
import type { Brand, CatalogItem } from "../../lib/types";
import { cop, likeTerm, useAsync } from "../../lib/util";
import { PANEL } from "../../lib/paths";

const loadBrands = async () => (await must(supabase.from("brands").select("*").order("name"))) as Brand[];

export function AdminProducts() {
  const [params, setParams] = useSearchParams();
  const [brand, q] = [params.get("marca") ?? "", params.get("q") ?? ""];
  const [limit, setLimit] = useState(60);
  const brands = useAsync(loadBrands, []);
  const { data, error, reload } = useAsync(async () => {
    let query = supabase.from("catalog").select("*");
    if (brand) query = query.eq("brand_id", brand);
    if (q) query = query.ilike("search_text", likeTerm(q));
    return (await must(query.order("created_at", { ascending: false }).limit(limit))) as CatalogItem[];
  }, [brand, q, limit]);
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; });
  return (
    <div className="page">
      <div className="pagehead"><h1>Productos</h1><Link className="btn small" to={`${PANEL}/productos/nuevo${brand ? `?marca=${brand}` : ""}`}>Nuevo producto</Link></div>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); set("q", String(new FormData(e.currentTarget).get("q")).trim()); }}>
        <label><span>Marca</span><select value={brand} onChange={(e) => set("marca", e.target.value)}><option value="">Todas</option>{brands.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label><span>Buscar por nombre o referencia</span><input name="q" type="search" maxLength={60} defaultValue={q} /></label>
      </form>
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : data.length === 0 ? <Empty title="No hay productos aquí" /> :
        <ul className="rows">{data.map((p) => (
          <li key={p.id}><Link to={`${PANEL}/productos/${p.id}`}><Picture path={p.image_path} alt="" /><span><b>{p.name}</b><small>{p.reference ? `Ref. ${p.reference}` : <span className="warn">Sin referencia</span>} · {p.brand_name} · {p.category_name}</small></span>
            <span className={p.stock <= 3 ? "warn" : ""}>{p.stock} uds.</span>{!p.active && <span className="pill">Oculto</span>}<b>{cop(p.final_price_cop)}</b></Link></li>))}</ul>}
      {data && data.length >= limit && <button className="btn ghost" onClick={() => setLimit(limit + 60)}>Cargar más</button>}
    </div>
  );
}
