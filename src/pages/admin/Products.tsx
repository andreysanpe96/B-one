import { GENDERS } from "../../lib/facets";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Empty, Failed, Field, Loading, Message, Picture } from "../../components/ui";
import { errorText, must, supabase } from "../../lib/supabase";
import type { Brand, CatalogItem, Category, Product, ProductImage, Variant } from "../../lib/types";
import { removeImage, uploadImage } from "../../lib/upload";
import { compareSizes, cop, likeTerm, slugify, useAsync } from "../../lib/util";
import { NotFound } from "../NotFound";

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
      <div className="pagehead"><h1>Productos</h1><Link className="btn small" to={`/admin/productos/nuevo${brand ? `?marca=${brand}` : ""}`}>Nuevo producto</Link></div>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); set("q", String(new FormData(e.currentTarget).get("q")).trim()); }}>
        <label><span>Marca</span><select value={brand} onChange={(e) => set("marca", e.target.value)}><option value="">Todas</option>{brands.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label><span>Buscar</span><input name="q" type="search" maxLength={60} defaultValue={q} /></label>
      </form>
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : data.length === 0 ? <Empty title="No hay productos aquí" /> :
        <ul className="rows">{data.map((p) => (
          <li key={p.id}><Link to={`/admin/productos/${p.id}`}><Picture path={p.image_path} alt="" /><span><b>{p.name}</b><small>{p.brand_name} · {p.category_name}</small></span>
            <span className={p.stock <= 3 ? "warn" : ""}>{p.stock} uds.</span>{!p.active && <span className="pill">Oculto</span>}<b>{cop(p.final_price_cop)}</b></Link></li>))}</ul>}
      {data && data.length >= limit && <button className="btn ghost" onClick={() => setLimit(limit + 60)}>Cargar más</button>}
    </div>
  );
}

type Full = Product & { images: ProductImage[]; variants: Variant[] };

export function AdminProduct() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const isNew = id === "nuevo";
  const go = useNavigate();
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0); // reinicia tallas y color después de agregar
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [sizeError, setSizeError] = useState("");
  const { data, error, reload } = useAsync(async () => {
    const [brands, categories, product] = await Promise.all([
      loadBrands(),
      must(supabase.from("categories").select("*").order("position")) as Promise<Category[]>,
      isNew ? null : supabase.from("products").select("*, images:product_images(id,path,position), variants:product_variants(*)").eq("id", id)
        .order("position", { referencedTable: "product_images" }).maybeSingle().then(({ data, error }) => { if (error) throw error; return data as Full | null; }),
    ]);
    return { brands, categories, product };
  }, [id]);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading />;
  const p = data.product;
  if (!isNew && !p) return <NotFound />;
  if (data.brands.length === 0) return <Empty title="Primero crea una marca"><Link className="btn" to="/admin/marcas">Ir a marcas</Link></Empty>;

  /** Ejecuta una acción mostrando el resultado y recargando los datos. */
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); setMsg({ kind: "ok", text: ok }); return true; } catch (e) { setMsg({ kind: "error", text: errorText(e) }); return false; }
    finally { setBusy(false); reload(); }
  };
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name")).trim();
    const row = {
      name, brand_id: String(f.get("brand")), category_id: String(f.get("category")), description: String(f.get("description")).trim(),
      price_cop: Number(f.get("price")), discount_percent: Number(f.get("discount")) || 0, active: f.get("active") === "on", featured: f.get("featured") === "on",
      gender: String(f.get("gender")) || null,
      wholesale_price_cop: Number(f.get("wholesale")) || null, wholesale_min: Number(f.get("wholesaleMin")) || null,
    };
    if (!row.wholesale_price_cop !== !row.wholesale_min) return setMsg({ kind: "error", text: "Para vender al por mayor escribe el precio y la cantidad mínima. Si no, deja los dos vacíos." });
    if (row.wholesale_price_cop && row.wholesale_price_cop >= Math.round(row.price_cop * (100 - row.discount_percent) / 100)) return setMsg({ kind: "error", text: "El precio al por mayor debe ser menor que el precio normal con descuento." });
    if (p) return void act(() => must(supabase.from("products").update(row).eq("id", p.id).select("id").single()), "Producto guardado.");
    setBusy(true);
    try {
      const slug = `${slugify(name) || "producto"}-${crypto.randomUUID().slice(0, 6)}`;
      const created = await must(supabase.from("products").insert({ ...row, slug }).select("id").single());
      go(`/admin/productos/${created.id}`, { replace: true });
      setMsg({ kind: "ok", text: "Producto creado. Ahora agrega fotos, tallas y stock." });
    } catch (err) { setMsg({ kind: "error", text: errorText(err) }); }
    setBusy(false);
  };
  const upload = (files: FileList | null) => files?.length && act(async () => {
    let position = Math.max(-1, ...p!.images.map((i) => i.position));
    for (const file of files) {
      const path = await uploadImage(file, "productos");
      try { await must(supabase.from("product_images").insert({ product_id: p!.id, path, position: ++position }).select("id").single()); }
      catch (e) { await removeImage(path); throw e; }
    }
  }, "Fotos agregadas.");
  const addVariants = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const sizes = [...new Set(`${f.get("sizes")},${f.get("moreSizes") ?? ""}`.split(",").map((s) => s.trim()).filter(Boolean))];
    setSizeError(sizes.length ? "" : "Marca al menos una talla.");
    if (sizes.length === 0) return;
    const color = String(f.get("color")).trim() || "Único";
    const rows = sizes.map((size) => ({ product_id: p!.id, size, color, color_hex: color === "Único" ? null : String(f.get("hex")) || null, stock: Number(f.get("stock")) || 0 }));
    if (await act(() => must(supabase.from("product_variants").insert(rows).select("id")), "Tallas agregadas.")) { form.reset(); setRound((n) => n + 1); }
  };
  const remove = async () => {
    if (!window.confirm(`¿Borrar ${p!.name}? No se puede deshacer. Los pedidos anteriores conservan su información.`)) return;
    const { error } = await supabase.from("products").delete().eq("id", p!.id);
    if (error) return setMsg({ kind: "error", text: errorText(error) });
    if (p!.images.length) await supabase.storage.from("catalogo").remove(p!.images.map((i) => i.path));
    go("/admin/productos", { replace: true });
  };

  return (
    <div className="page split">
      <form className="form" onSubmit={save} key={p?.id ?? "nuevo"}>
        <Link to="/admin/productos">Volver a productos</Link>
        <h1>{p?.name ?? "Nuevo producto"}</h1>
        {msg && <Message kind={msg.kind}>{msg.text}</Message>}
        <Field label="Nombre"><input name="name" required maxLength={120} defaultValue={p?.name} /></Field>
        <Field label="Marca"><select name="brand" required defaultValue={p?.brand_id ?? params.get("marca") ?? ""}><option value="" disabled>Elige</option>{data.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
        <Field label="Categoría"><select name="category" required defaultValue={p?.category_id ?? ""}><option value="" disabled>Elige</option>{data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Género" hint="Sirve para el filtro del catálogo."><select name="gender" defaultValue={p?.gender ?? ""}><option value="">Sin definir</option>{GENDERS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
        <Field label="Descripción"><textarea name="description" rows={5} maxLength={4000} defaultValue={p?.description} /></Field>
        <Field label="Precio (COP)" hint="Sin puntos. Ejemplo: 89900"><input name="price" type="number" required min={100} max={100000000} step={1} defaultValue={p?.price_cop} /></Field>
        <Field label="Descuento (%)"><input name="discount" type="number" min={0} max={90} step={1} defaultValue={p?.discount_percent ?? 0} /></Field>
        <fieldset className="form pair"><legend>Ventas al por mayor (opcional)</legend>
          <Field label="Precio por unidad (COP)"><input name="wholesale" type="number" min={100} max={100000000} step={1} defaultValue={p?.wholesale_price_cop ?? ""} /></Field>
          <Field label="Desde cuántas unidades" hint="Suma todas las tallas y colores."><input name="wholesaleMin" type="number" min={2} max={500} step={1} defaultValue={p?.wholesale_min ?? ""} /></Field>
        </fieldset>
        <label className="check"><input name="active" type="checkbox" defaultChecked={p?.active ?? false} /><span>Visible en la tienda</span></label>
        <label className="check"><input name="featured" type="checkbox" defaultChecked={p?.featured ?? false} /><span>Mostrar primero en la sección de su marca</span></label>
        <button className="btn" disabled={busy}>{busy ? "Guardando…" : p ? "Guardar producto" : "Crear producto"}</button>
        {p && <button type="button" className="link" onClick={remove}>Borrar producto</button>}
      </form>
      {p && <aside className="summary">
        <h2>Fotos</h2>
        <div className="photos">{p.images.map((im, i) => (
          <figure key={im.id}><Picture path={im.path} alt={`Foto ${i + 1}`} />
            <figcaption>{i === 0 ? "Principal" : <button className="link" disabled={busy} onClick={() => act(() => must(supabase.from("product_images").update({ position: p.images[0].position - 1 }).eq("id", im.id).select("id").single()), "Foto principal cambiada.")}>Principal</button>}
              <button className="link" disabled={busy} onClick={() => act(async () => { await must(supabase.from("product_images").delete().eq("id", im.id).select("id").single()); await removeImage(im.path); }, "Foto borrada.")}>Borrar</button></figcaption></figure>))}</div>
        <Field label="Agregar fotos"><input type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} /></Field>
        <h2>Inventario</h2>
        {p.variants.length === 0 && <p className="warn">Sin tallas ni stock no se puede vender.</p>}
        <ul className="stock">{[...p.variants].sort((a, b) => a.color.localeCompare(b.color) || compareSizes(a.size, b.size)).map((v) => <StockRow key={`${v.id}-${v.stock}`} v={v} busy={busy} act={act} />)}</ul>
        <form className="form panel" onSubmit={addVariants}>
          <h3>Agregar tallas</h3>
          <SizeField key={`${round}-${p.category_id}`} category={data.categories.find((c) => c.id === p.category_id)?.slug} error={sizeError} />
          <ColorField key={round} used={p.variants} />
          <Field label="Stock de cada talla"><input name="stock" type="number" min={0} max={100000} defaultValue={0} /></Field>
          <button className="btn" disabled={busy}>Agregar</button>
        </form>
      </aside>}
    </div>
  );
}

const ONE_SIZE = "Única";
const SIZES: Record<string, string[]> = {
  Ropa: ["XS", "S", "M", "L", "XL", "XXL"],
  Zapatos: ["34", "35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45"],
  Jeans: ["26", "28", "30", "32", "34", "36", "38", "40", "42"],
  [ONE_SIZE]: [ONE_SIZE],
};
/** Tipo que se abre según la categoría del producto; las demás abren Ropa. */
const SIZE_KIND: Record<string, string> = { zapatos: "Zapatos", chanclas: "Zapatos", jeans: "Jeans", gorras: ONE_SIZE, relojes: ONE_SIZE, perfumes: ONE_SIZE, medias: ONE_SIZE };

function SizeField({ category = "", error }: { category?: string; error: string }) {
  const [kind, setKind] = useState(SIZE_KIND[category] ?? "Ropa");
  const [picked, setPicked] = useState<string[]>([]);
  const single = kind === ONE_SIZE;
  return (
    <>
      <Field label="Tipo de talla"><select value={kind} onChange={(e) => { setKind(e.target.value); setPicked([]); }}>
        {Object.keys(SIZES).map((k) => <option key={k} value={k}>{k === ONE_SIZE ? "Talla única" : k}</option>)}</select></Field>
      <input type="hidden" name="sizes" value={single ? ONE_SIZE : picked.join(",")} />
      {!single && <>
        <fieldset><legend>Tallas</legend><div className="options">{SIZES[kind].map((t) => (
          <button key={t} type="button" aria-pressed={picked.includes(t)}
            onClick={() => setPicked((l) => l.includes(t) ? l.filter((x) => x !== t) : [...l, t])}>{t}</button>))}</div></fieldset>
        <Field label="Otras tallas (opcional)" hint="Separadas por comas. Medias tallas con punto: 38.5"><input name="moreSizes" maxLength={200} /></Field>
      </>}
      {error && <p className="warn" role="alert">{error}</p>}
    </>
  );
}

const COLORS: [name: string, hex: string][] = [
  ["Negro", "#171718"], ["Blanco", "#ffffff"], ["Gris", "#8e8e93"], ["Gris oscuro", "#48484a"], ["Beige", "#d9c7a7"], ["Crema", "#f3ead7"],
  ["Café", "#6b4430"], ["Azul", "#1f5fbf"], ["Azul oscuro", "#1b2a4a"], ["Azul claro", "#9cc3e6"], ["Verde", "#2e7d4f"], ["Verde oliva", "#6b6b3a"],
  ["Rojo", "#c62828"], ["Vinotinto", "#6d1a2d"], ["Rosado", "#f2a7bd"], ["Morado", "#6a3d9a"], ["Amarillo", "#f5c518"], ["Mostaza", "#c9952b"],
  ["Naranja", "#ef7d22"], ["Dorado", "#c5a253"], ["Plateado", "#c0c0c5"], ["Multicolor", ""],
];
const OTHER = "otro";

/** Lista de colores con su muestra. Los que el producto ya usa conservan su nombre y su muestra. */
function ColorField({ used }: { used: Variant[] }) {
  const [pick, setPick] = useState("");
  const options = new Map(COLORS);
  for (const v of used) if (v.color !== "Único") options.set(v.color, v.color_hex ?? "");
  const hex = options.get(pick) ?? "";
  return (
    <>
      <Field label="Color"><span className="colorpick">
        <select name={pick === OTHER ? undefined : "color"} value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">Sin color</option>
          {[...options.keys()].map((c) => <option key={c}>{c}</option>)}
          <option value={OTHER}>Otro color…</option>
        </select>
        {hex && <svg viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" fill={hex} /></svg>}
      </span></Field>
      {pick === OTHER ? <>
        <Field label="Nombre del color"><input name="color" required maxLength={40} autoFocus /></Field>
        <Field label="Muestra del color"><input name="hex" type="color" defaultValue="#171718" /></Field>
      </> : <input name="hex" type="hidden" value={hex} />}
    </>
  );
}

function StockRow({ v, busy, act }: { v: Variant; busy: boolean; act: (fn: () => Promise<unknown>, ok: string) => Promise<boolean> }) {
  const [n, setN] = useState(String(v.stock));
  const label = `${v.color} / ${v.size}`;
  return (
    <li>
      <span>{label}</span>
      <input type="number" min={0} max={100000} aria-label={`Stock de ${label}`} value={n} onChange={(e) => setN(e.target.value)} />
      <button className="btn small" disabled={busy || n === "" || Number(n) === v.stock}
        onClick={() => act(async () => { const { error } = await supabase.rpc("set_stock", { p_variant: v.id, p_expected: v.stock, p_new: Number(n) }); if (error) throw error; }, "Stock actualizado.")}>Guardar</button>
      <button className="link" disabled={busy} onClick={() => window.confirm(`¿Borrar ${label}?`) && act(() => must(supabase.from("product_variants").delete().eq("id", v.id).select("id").single()), "Talla borrada.")}>Borrar</button>
    </li>
  );
}
