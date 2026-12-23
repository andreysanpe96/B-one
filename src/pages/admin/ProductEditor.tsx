import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Modal } from "../../components/Modal";
import { Empty, Failed, Loading } from "../../components/ui";
import { GENDERS } from "../../lib/facets";
import { checkTones, COLORS, kindFor, newTone, ONE_SIZE, SHOES, SIZES, sizesFor, tonesOf, usSize, variantRows, type Tone } from "../../lib/sizes";
import { errorText, imageUrl, must, supabase } from "../../lib/supabase";
import type { Brand, Category, Product, ProductImage, Variant } from "../../lib/types";
import { removeImage, uploadImage } from "../../lib/upload";
import { slugify, useAsync } from "../../lib/util";
import { NotFound } from "../NotFound";

type Full = Product & { images: ProductImage[]; variants: Variant[] };
type Result = { kind: "ok" | "error"; title: string; body?: ReactNode; created?: boolean };

export function AdminProduct() {
  const { id = "" } = useParams();
  const isNew = id === "nuevo";
  const go = useNavigate();
  const [result, setResult] = useState<Result | null>(null);
  const [round, setRound] = useState(0); // empieza un formulario limpio
  const { data, error, reload } = useAsync(async () => {
    const [brands, categories, product] = await Promise.all([
      must(supabase.from("brands").select("*").order("name")) as Promise<Brand[]>,
      must(supabase.from("categories").select("*").order("position")) as Promise<Category[]>,
      isNew ? null : supabase.from("products").select("*, images:product_images(id,path,position), variants:product_variants(*)").eq("id", id)
        .order("position", { referencedTable: "product_images" }).maybeSingle().then(({ data, error }) => { if (error) throw error; return data as Full | null; }),
    ]);
    return { brands, categories, product, id, stamp: crypto.randomUUID() };
  }, [id]);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data || data.id !== id) return <Loading />;
  if (!isNew && !data.product) return <NotFound />;
  if (data.brands.length === 0) return <Empty title="Primero crea una marca"><Link className="btn" to="/admin/marcas">Ir a marcas</Link></Empty>;
  const list = <button className="btn ghost" onClick={() => go("/admin/productos")}>Ver productos</button>;
  return (
    <>
      <Editor key={`${data.stamp}-${round}`} product={data.product} brands={data.brands} categories={data.categories} onResult={setResult} />
      {result && <Modal kind={result.kind} title={result.title} onClose={() => { setResult(null); if (result.created) go("/admin/productos"); else if (result.kind === "ok") reload(); }}
        actions={result.kind === "error" ? <button className="btn" onClick={() => setResult(null)}>Volver y corregir</button>
          : result.created ? <><button className="btn" onClick={() => { setResult(null); setRound((n) => n + 1); }}>Crear otro producto</button>{list}</>
          : <><button className="btn" onClick={() => { setResult(null); reload(); }}>Seguir editando</button>{list}</>}>{result.body}</Modal>}
    </>
  );
}

type Photo = { key: string; path?: string; file?: File; url: string };

function Label({ text, required, hint, children }: { text: string; required?: boolean; hint?: string; children: ReactNode }) {
  return <label className="field"><span className={required ? "req" : undefined}>{text}</span>{children}{hint && <small>{hint}</small>}</label>;
}

function Editor({ product: p, brands, categories, onResult }: { product: Full | null; brands: Brand[]; categories: Category[]; onResult: (r: Result) => void }) {
  const [params] = useSearchParams();
  const go = useNavigate();
  const slugOf = (id: string) => categories.find((c) => c.id === id)?.slug;
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<Set<string>>(new Set());
  const [photos, setPhotos] = useState<Photo[]>(() => p?.images.map((i) => ({ key: i.id, path: i.path, url: imageUrl(i.path) })) ?? []);
  const [tones, setTones] = useState<Tone[]>(() => tonesOf(p?.variants ?? []));
  const [removed, setRemoved] = useState<string[]>([]);
  const [kind, setKind] = useState(() => {
    const saved = p?.variants.map((v) => v.size) ?? [];
    return Object.keys(SIZES).find((k) => saved.length > 0 && saved.every((s) => SIZES[k].includes(s))) ?? kindFor(slugOf(p?.category_id ?? ""));
  });
  const [extra, setExtra] = useState<string[]>([]);
  const [other, setOther] = useState("");

  // Libera las vistas previas al salir.
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  /** Quita la marca de error de un campo cuando se corrige. */
  const fixed = (name: string) => setBad((s) => (s.has(name) ? new Set([...s].filter((x) => x !== name)) : s));
  const flag = (name: string) => bad.has(name) || undefined;
  const addPhotos = (files: FileList | null) => {
    const added = [...(files ?? [])].map((file) => { const url = URL.createObjectURL(file); urls.current.push(url); return { key: crypto.randomUUID(), file, url }; });
    setPhotos((l) => [...l, ...added].slice(0, 12));
    if (added.length) fixed("photos");
  };
  const patch = (key: string, f: (t: Tone) => Tone) => setTones((l) => l.map((t) => (t.key === key ? f(t) : t)));
  const forget = (cells: Tone["cells"]) => setRemoved((l) => [...l, ...Object.values(cells).flatMap((c) => c.id ?? [])]);
  const toggle = (t: Tone, size: string) => {
    const { [size]: cell, ...rest } = t.cells;
    if (cell) { forget({ [size]: cell }); patch(t.key, (x) => ({ ...x, cells: rest })); }
    else patch(t.key, (x) => ({ ...x, cells: { ...x.cells, [size]: { stock: "" } } }));
  };
  const pickCategory = (id: string) => { if (tones.every((t) => Object.keys(t.cells).length === 0)) setKind(kindFor(slugOf(id))); };
  const addSize = () => {
    const list = other.split(",").map((s) => s.trim().toUpperCase().slice(0, 20)).filter(Boolean).map((s) => (kind === SHOES ? usSize(s) : s));
    setExtra((l) => [...new Set([...l, ...list])]); setOther("");
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const num = (k: string) => (text(k) === "" ? null : Number(text(k)));
    const row = {
      name: text("name"), reference: text("reference"), brand_id: text("brand"), category_id: text("category"), gender: text("gender"),
      description: text("description"), price_cop: num("price"), discount_percent: num("discount") ?? 0,
      wholesale_price_cop: num("wholesale"), wholesale_min: num("wholesaleMin"), active: f.get("active") === "on", featured: f.get("featured") === "on",
    };
    const missing: [string, string][] = [];
    const need = (ok: unknown, field: string, label: string) => { if (!ok) missing.push([field, label]); };
    const whole = (n: number | null, min: number, max: number) => n !== null && Number.isInteger(n) && n >= min && n <= max;
    need(row.name, "name", "Nombre");
    need(row.reference, "reference", "Referencia");
    need(row.brand_id, "brand", "Marca");
    need(row.category_id, "category", "Categoría");
    need(row.gender, "gender", "Género");
    need(whole(row.price_cop, 100, 100000000), "price", "Precio: un número sin puntos, desde 100");
    need(whole(row.discount_percent, 0, 90), "discount", "Descuento: entre 0 y 90");
    const final = Math.round((row.price_cop ?? 0) * (100 - row.discount_percent) / 100);
    if ((row.wholesale_price_cop === null) !== (row.wholesale_min === null)) missing.push(["wholesale", "Ventas al por mayor: escribe el precio y la cantidad, o deja los dos vacíos"]);
    else if (row.wholesale_price_cop !== null && !(whole(row.wholesale_price_cop, 100, final - 1) && whole(row.wholesale_min, 2, 500)))
      missing.push(["wholesale", "Ventas al por mayor: el precio debe ser menor que el normal y la cantidad estar entre 2 y 500"]);
    need(photos.length, "photos", "Foto: agrega al menos una");
    for (const t of checkTones(tones)) missing.push(["sizes", t]);
    setBad(new Set(missing.map(([k]) => k)));
    if (missing.length) return onResult({ kind: "error", title: p ? "No se guardó el producto" : "No se creó el producto", body: <><p>Completa o corrige:</p><ul>{missing.map(([, t]) => <li key={t}>{t}</li>)}</ul></> });

    setBusy(true);
    const uploaded: string[] = [];
    try {
      const paths: string[] = [];
      for (const ph of photos) {
        if (ph.path) { paths.push(ph.path); continue; }
        const path = await uploadImage(ph.file!, "productos");
        uploaded.push(path); paths.push(path);
      }
      // Datos, fotos y tallas se guardan juntos: si algo falla, no queda un producto a medias.
      const saved = await must(supabase.rpc("save_product", {
        p_id: p?.id ?? null,
        p_data: p ? row : { ...row, slug: `${slugify(row.name) || "producto"}-${crypto.randomUUID().slice(0, 6)}` },
        p_images: paths, p_variants: variantRows(tones), p_removed: removed,
      })) as { id: string; removed_images: string[] };
      if (saved.removed_images.length) await supabase.storage.from("catalogo").remove(saved.removed_images);
      onResult({ kind: "ok", created: !p, title: p ? "Producto guardado" : "Producto creado",
        body: <p>{row.name} (ref. {row.reference}) {row.active ? "ya está visible en la tienda." : "está guardado, pero oculto en la tienda."}</p> });
    } catch (err) {
      for (const path of uploaded) await removeImage(path);
      onResult({ kind: "error", title: p ? "No se guardó el producto" : "No se creó el producto", body: <p>{errorText(err)}</p> });
    }
    setBusy(false);
  };
  const remove = async () => {
    if (!window.confirm(`¿Borrar ${p!.name}? No se puede deshacer. Los pedidos anteriores conservan su información.`)) return;
    const { error } = await supabase.from("products").delete().eq("id", p!.id);
    if (error) return onResult({ kind: "error", title: "No se borró el producto", body: <p>{errorText(error)}</p> });
    if (p!.images.length) await supabase.storage.from("catalogo").remove(p!.images.map((i) => i.path));
    go("/admin/productos", { replace: true });
  };

  return (
    <form className="page form editor" onSubmit={submit} noValidate
      onChange={(e) => fixed({ wholesaleMin: "wholesale" }[(e.target as unknown as HTMLInputElement).name] ?? (e.target as unknown as HTMLInputElement).name)}>
      <Link to="/admin/productos">Volver a productos</Link>
      <h1>{p?.name ?? "Nuevo producto"}</h1>
      <p className="muted">Los campos con <span className="req" aria-label="asterisco" /> son obligatorios.</p>

      <section aria-labelledby="e-datos">
        <h2 id="e-datos">Datos</h2>
        <Label text="Nombre" required><input name="name" required maxLength={120} aria-invalid={flag("name")} defaultValue={p?.name} /></Label>
        <div className="cols">
          <Label text="Referencia" required hint="El código con el que identificas el producto."><input name="reference" required maxLength={60} aria-invalid={flag("reference")} defaultValue={p?.reference ?? ""} /></Label>
          <Label text="Marca" required><select name="brand" required aria-invalid={flag("brand")} defaultValue={p?.brand_id ?? params.get("marca") ?? ""}><option value="" disabled>Elige</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Label>
          <Label text="Categoría" required><select name="category" required aria-invalid={flag("category")} defaultValue={p?.category_id ?? ""} onChange={(e) => pickCategory(e.target.value)}><option value="" disabled>Elige</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Label>
          <Label text="Género" required><select name="gender" required aria-invalid={flag("gender")} defaultValue={p?.gender ?? ""}><option value="" disabled>Elige</option>{GENDERS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Label>
        </div>
        <Label text="Descripción"><textarea name="description" rows={4} maxLength={4000} defaultValue={p?.description} /></Label>
      </section>

      <section aria-labelledby="e-precio">
        <h2 id="e-precio">Precio</h2>
        <div className="cols">
          <Label text="Precio (COP)" required hint="Sin puntos. Ejemplo: 89900"><input name="price" type="number" inputMode="numeric" required min={100} max={100000000} step={1} aria-invalid={flag("price")} defaultValue={p?.price_cop} /></Label>
          <Label text="Descuento (%)"><input name="discount" type="number" inputMode="numeric" min={0} max={90} step={1} aria-invalid={flag("discount")} defaultValue={p?.discount_percent ?? 0} /></Label>
          <Label text="Precio al por mayor, por unidad"><input name="wholesale" type="number" inputMode="numeric" min={100} step={1} aria-invalid={flag("wholesale")} defaultValue={p?.wholesale_price_cop ?? ""} /></Label>
          <Label text="Al por mayor desde" hint="Unidades, sumando tallas y colores."><input name="wholesaleMin" type="number" inputMode="numeric" min={2} max={500} step={1} aria-invalid={flag("wholesale")} defaultValue={p?.wholesale_min ?? ""} /></Label>
        </div>
      </section>

      <section aria-labelledby="e-fotos">
        <h2 id="e-fotos" className="req">Fotos</h2>
        {photos.length > 0 && <div className="photos">{photos.map((ph, i) => (
          <figure key={ph.key}><img className="pic" src={ph.url} alt={`Foto ${i + 1}`} />
            <figcaption>{i === 0 ? "Principal" : <button type="button" className="link" onClick={() => setPhotos((l) => [ph, ...l.filter((x) => x !== ph)])}>Hacer principal</button>}
              <button type="button" className="link" aria-label={`Quitar foto ${i + 1}`} onClick={() => setPhotos((l) => l.filter((x) => x !== ph))}>Quitar</button></figcaption></figure>))}</div>}
        <Label text="Agregar fotos" hint="Hasta 12. Puedes elegir varias a la vez."><input type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" aria-invalid={flag("photos")} disabled={photos.length >= 12} onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} /></Label>
      </section>

      <section aria-labelledby="e-tallas">
        <h2 id="e-tallas" className="req">Colores, tallas y stock</h2>
        <p className="muted">Marca las tallas que hay de cada color y escribe cuántas unidades tienes. Con stock 0, la talla se ve tachada con una X en la tienda.</p>
        <div className="cols">
          <Label text="Tipo de talla" hint={kind === SHOES ? "Usa la numeración de hombre o de mujer según el género del producto: no son iguales." : undefined}><select value={kind} onChange={(e) => setKind(e.target.value)}>{Object.keys(SIZES).map((k) => <option key={k} value={k}>{k === ONE_SIZE ? "Talla única" : k}</option>)}</select></Label>
          <div className="inline"><Label text="Agregar otra talla"><input value={other} maxLength={60} placeholder={kind === SHOES ? "13.5, 14" : "3XL"} onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSize(); } }} /></Label><button type="button" className="btn ghost" disabled={!other.trim()} onClick={addSize}>Agregar</button></div>
        </div>
        {tones.map((t, i) => (
          <div className="tone" key={t.key} role="group" aria-label={`Color ${t.color || i + 1}`}>
            <div className="tonehead">
              <Label text="Color"><span className="colorpick">
                <select value={t.custom ? "otro" : t.color} aria-invalid={flag("sizes") && tones.length > 1 && !t.color ? true : undefined}
                  onChange={(e) => { const v = e.target.value; patch(t.key, (x) => v === "otro" ? { ...x, custom: true, color: "", hex: "#171718" } : { ...x, custom: false, color: v, hex: new Map(COLORS).get(v) ?? "" }); }}>
                  <option value="">Sin color</option>{COLORS.map(([c]) => <option key={c}>{c}</option>)}<option value="otro">Otro color…</option>
                </select>
                {!t.custom && t.hex && <svg viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" fill={t.hex} /></svg>}
              </span></Label>
              {t.custom && <><Label text="Nombre del color"><input value={t.color} maxLength={40} onChange={(e) => patch(t.key, (x) => ({ ...x, color: e.target.value }))} /></Label>
                <Label text="Muestra"><input type="color" value={t.hex || "#171718"} onChange={(e) => patch(t.key, (x) => ({ ...x, hex: e.target.value }))} /></Label></>}
              {tones.length > 1 && <button type="button" className="link" onClick={() => { forget(t.cells); setTones((l) => l.filter((x) => x !== t)); }}>Quitar color</button>}
            </div>
            <ul className="sizes">{sizesFor(kind, extra, t).map((s) => {
              const cell = t.cells[s];
              return (
                <li key={s} className={cell ? "on" : undefined}>
                  <button type="button" aria-pressed={!!cell} aria-label={`Talla ${s}`} onClick={() => toggle(t, s)}>{s}</button>
                  <input inputMode="numeric" placeholder={cell ? "Stock" : ""} disabled={!cell} aria-label={`Stock de talla ${s}${t.color ? `, ${t.color}` : ""}`} aria-invalid={flag("sizes") && cell && cell.stock === "" ? true : undefined}
                    value={cell?.stock ?? ""} onChange={(e) => { const stock = e.target.value.replace(/\D/g, "").slice(0, 6); patch(t.key, (x) => ({ ...x, cells: { ...x.cells, [s]: { ...x.cells[s], stock } } })); }} />
                </li>);
            })}</ul>
          </div>))}
        <button type="button" className="btn ghost" onClick={() => setTones((l) => [...l, newTone()])}>Agregar otro color</button>
      </section>

      <section aria-labelledby="e-tienda">
        <h2 id="e-tienda">En la tienda</h2>
        <label className="check"><input name="active" type="checkbox" defaultChecked={p?.active ?? true} /><span>Visible en la tienda</span></label>
        <label className="check"><input name="featured" type="checkbox" defaultChecked={p?.featured ?? false} /><span>Mostrar primero en la sección de su marca</span></label>
        <div className="actions"><button className="btn" disabled={busy}>{busy ? "Guardando…" : p ? "Guardar producto" : "Crear producto"}</button>
          {p && <button type="button" className="link" disabled={busy} onClick={remove}>Borrar producto</button>}</div>
      </section>
    </form>
  );
}
