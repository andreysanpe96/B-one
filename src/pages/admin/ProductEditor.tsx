import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Modal } from "../../components/Modal";
import { Swatch } from "../../components/Swatch";
import { Empty, Failed, Loading } from "../../components/ui";
import { GENDERS } from "../../lib/facets";
import { checkTones, COLORS, finalRef, kindFor, newTone, ONE_SIZE, SHOES, SIZES, sizesFor, tonesOf, usSize, variantRows, type Tone } from "../../lib/sizes";
import { errorText, imageUrl, must, supabase } from "../../lib/supabase";
import type { Brand, Category, Product, ProductImage, Variant } from "../../lib/types";
import { removeImage, uploadImage } from "../../lib/upload";
import { slugify, useAsync } from "../../lib/util";
import { NotFound } from "../NotFound";
import { PANEL } from "../../lib/paths";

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
      isNew ? null : supabase.from("products").select("*, images:product_images(id,path,position,color), variants:product_variants(*)").eq("id", id)
        .order("position", { referencedTable: "product_images" }).maybeSingle().then(({ data, error }) => { if (error) throw error; return data as Full | null; }),
    ]);
    return { brands, categories, product, id, stamp: crypto.randomUUID() };
  }, [id]);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data || data.id !== id) return <Loading />;
  if (!isNew && !data.product) return <NotFound />;
  if (data.brands.length === 0) return <Empty title="Primero crea una marca"><Link className="btn" to={`${PANEL}/marcas`}>Ir a marcas</Link></Empty>;
  const list = <button className="btn ghost" onClick={() => go(`${PANEL}/productos`)}>Ver productos</button>;
  return (
    <>
      <Editor key={`${data.stamp}-${round}`} product={data.product} brands={data.brands} categories={data.categories} onResult={setResult} />
      {result && <Modal kind={result.kind} title={result.title} onClose={() => { setResult(null); if (result.created) go(`${PANEL}/productos`); else if (result.kind === "ok") reload(); }}
        actions={result.kind === "error" ? <button className="btn" onClick={() => setResult(null)}>Volver y corregir</button>
          : result.created ? <><button className="btn" onClick={() => { setResult(null); setRound((n) => n + 1); }}>Crear otro producto</button>{list}</>
          : <><button className="btn" onClick={() => { setResult(null); reload(); }}>Seguir editando</button>{list}</>}>{result.body}</Modal>}
    </>
  );
}

/** `tone` es el bloque de color al que pertenece; vacío = todos los colores. */
type Photo = { key: string; path?: string; file?: File; url: string; tone: string };
const MAX_PHOTOS = 24;

/** El lector termina con Enter: en vez de guardar el producto, pasa a la siguiente casilla. */
function nextCode(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const all = [...e.currentTarget.form!.querySelectorAll<HTMLInputElement>(".codes[open] input")];
  all[all.indexOf(e.currentTarget) + 1]?.focus();
}

function Label({ text, required, children }: { text: string; required?: boolean; children: ReactNode }) {
  return <label className="field"><span className={required ? "req" : undefined}>{text}</span>{children}</label>;
}

function Editor({ product: p, brands, categories, onResult }: { product: Full | null; brands: Brand[]; categories: Category[]; onResult: (r: Result) => void }) {
  const [params] = useSearchParams();
  const go = useNavigate();
  const slugOf = (id: string) => categories.find((c) => c.id === id)?.slug;
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<Set<string>>(new Set());
  const [tones, setTones] = useState<Tone[]>(() => tonesOf(p?.variants ?? []));
  const [photos, setPhotos] = useState<Photo[]>(() => p?.images.map((i) => ({
    key: i.id, path: i.path, url: imageUrl(i.path), tone: (i.color && tones.find((t) => t.color === i.color)?.key) || "" })) ?? []);
  const [reference, setReference] = useState(p?.reference ?? "");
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
  const addPhotos = (files: FileList | null, tone: string) => {
    const added = [...(files ?? [])].map((file) => { const url = URL.createObjectURL(file); urls.current.push(url); return { key: crypto.randomUUID(), file, url, tone }; });
    setPhotos((l) => [...l, ...added].slice(0, MAX_PHOTOS));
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
      const image_colors: Record<string, string> = {};
      for (const ph of photos) {
        const path = ph.path ?? await uploadImage(ph.file!, "productos");
        if (!ph.path) uploaded.push(path);
        paths.push(path);
        const color = tones.find((t) => t.key === ph.tone)?.color.trim();
        if (color) image_colors[path] = color;
      }
      const data = { ...row, image_colors };
      // Datos, fotos y tallas se guardan juntos: si algo falla, no queda un producto a medias.
      const saved = await must(supabase.rpc("save_product", {
        p_id: p?.id ?? null,
        p_data: p ? data : { ...data, slug: `${slugify(row.name) || "producto"}-${crypto.randomUUID().slice(0, 6)}` },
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
    go(`${PANEL}/productos`, { replace: true });
  };

  const finals = tones.filter((t) => t.ref.trim()).map((t) => finalRef(reference, t.ref));
  // Con varios colores, las fotos se agrupan por color.
  const byColor = tones.length > 1;
  const groups: { key: string; name: string; tone?: Tone }[] = [
    ...(byColor ? tones.map((tone, i) => ({ key: tone.key, name: tone.color || `Color ${i + 1}`, tone })) : []), { key: "", name: "Todos los colores" }];

  return (
    <form className="page form editor" onSubmit={submit} noValidate
      onChange={(e) => fixed({ wholesaleMin: "wholesale" }[(e.target as unknown as HTMLInputElement).name] ?? (e.target as unknown as HTMLInputElement).name)}>
      <header><Link to={`${PANEL}/productos`}>Productos</Link><h1>{p?.name ?? "Nuevo producto"}</h1><small><span className="req" aria-hidden="true" /> obligatorio</small></header>

      <section className="data" aria-label="Datos y precio">
        <Label text="Nombre" required><input name="name" required maxLength={120} aria-invalid={flag("name")} defaultValue={p?.name} /></Label>
        <Label text="Referencia" required><input name="reference" required maxLength={60} aria-invalid={flag("reference")} value={reference} onChange={(e) => setReference(e.target.value)} />
          {finals.length > 0 && <small className="finals">{finals.length > 1 ? "Finales" : "Final"}: <b>{finals.join(", ")}</b></small>}</Label>
        <Label text="Marca" required><select name="brand" required aria-invalid={flag("brand")} defaultValue={p?.brand_id ?? params.get("marca") ?? ""}><option value="" disabled>Elige</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Label>
        <Label text="Categoría" required><select name="category" required aria-invalid={flag("category")} defaultValue={p?.category_id ?? ""} onChange={(e) => pickCategory(e.target.value)}><option value="" disabled>Elige</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Label>
        <Label text="Género" required><select name="gender" required aria-invalid={flag("gender")} defaultValue={p?.gender ?? ""}><option value="" disabled>Elige</option>{GENDERS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Label>
        <Label text="Precio (COP)" required><input name="price" type="number" inputMode="numeric" required min={100} max={100000000} step={1} placeholder="89900" aria-invalid={flag("price")} defaultValue={p?.price_cop} /></Label>
        <Label text="Descuento (%)"><input name="discount" type="number" inputMode="numeric" min={0} max={90} step={1} aria-invalid={flag("discount")} defaultValue={p?.discount_percent ?? 0} /></Label>
        <Label text="Por mayor, c/u (COP)"><input name="wholesale" type="number" inputMode="numeric" min={100} step={1} placeholder="Opcional" aria-invalid={flag("wholesale")} defaultValue={p?.wholesale_price_cop ?? ""} /></Label>
        <Label text="Por mayor desde (uds.)"><input name="wholesaleMin" type="number" inputMode="numeric" min={2} max={500} step={1} placeholder="Opcional" aria-invalid={flag("wholesale")} defaultValue={p?.wholesale_min ?? ""} /></Label>
        <Label text="Descripción"><textarea name="description" rows={3} maxLength={4000} defaultValue={p?.description} /></Label>
        <label className="check"><input name="active" type="checkbox" defaultChecked={p?.active ?? true} /><span>Visible en la tienda</span></label>
        <label className="check"><input name="featured" type="checkbox" defaultChecked={p?.featured ?? false} /><span>Primero en su marca</span></label>
      </section>

      <section className="stockbox" aria-labelledby="e-tallas">
        <h2 id="e-tallas" className="req">Colores, tallas y stock</h2>
        <div className="duo">
          <Label text="Tipo de talla"><select value={kind} onChange={(e) => setKind(e.target.value)}>{Object.keys(SIZES).map((k) => <option key={k} value={k}>{k === ONE_SIZE ? "Talla única" : k}</option>)}</select></Label>
          <div className="join"><Label text="Otra talla"><input value={other} maxLength={60} placeholder={kind === SHOES ? "13.5, 14" : "3XL"} onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSize(); } }} /></Label><button type="button" className="btn ghost" aria-label="Agregar talla" disabled={!other.trim()} onClick={addSize}>+</button></div>
        </div>
        <small>Marca cada talla y escribe su stock. Con 0 sale con una X en la tienda.{kind === SHOES && " Usa la numeración de hombre o de mujer según el género."}</small>
        {tones.map((t, i) => (
          <div className="tone" key={t.key} role="group" aria-label={`Color ${t.color || i + 1}`}>
            <div className="tonehead">
              <Label text="Color"><span className="colorpick">
                <select value={t.custom ? "otro" : t.color} aria-invalid={flag("sizes") && tones.length > 1 && !t.color ? true : undefined}
                  onChange={(e) => { const v = e.target.value; patch(t.key, (x) => v === "otro" ? { ...x, custom: true, color: "", hex: "#171718" } : { ...x, custom: false, color: v, hex: new Map(COLORS).get(v) ?? "" }); }}>
                  <option value="">Sin color</option>{COLORS.map(([c]) => <option key={c}>{c}</option>)}<option value="otro">Otro color…</option>
                </select>
                {!t.custom && t.color && <Swatch hex={t.hex || null} name={t.color} />}
              </span></Label>
              {t.custom && <><Label text="Nombre del color"><input value={t.color} maxLength={40} onChange={(e) => patch(t.key, (x) => ({ ...x, color: e.target.value }))} /></Label>
                <Label text="Muestra"><input type="color" value={t.hex || "#171718"} onChange={(e) => patch(t.key, (x) => ({ ...x, hex: e.target.value }))} /></Label></>}
              <Label text="Referencia color"><input value={t.ref} maxLength={20} placeholder="NEG, 01…" aria-invalid={flag("sizes") && tones.some((x) => x !== t && x.ref.trim() && x.ref.trim().toLowerCase() === t.ref.trim().toLowerCase()) ? true : undefined}
                onChange={(e) => patch(t.key, (x) => ({ ...x, ref: e.target.value }))} /></Label>
              {tones.length > 1 && <button type="button" className="link" aria-label={`Quitar color ${t.color || i + 1}`} onClick={() => { forget(t.cells); setTones((l) => l.filter((x) => x !== t)); setPhotos((l) => l.map((x) => (x.tone === t.key ? { ...x, tone: "" } : x))); }}>Quitar</button>}
            </div>
            <ul className="sizes">{sizesFor(kind, extra, t).map((s) => {
              const cell = t.cells[s];
              return (
                <li key={s} className={cell ? "on" : undefined}>
                  <button type="button" aria-pressed={!!cell} aria-label={`Talla ${s}`} onClick={() => toggle(t, s)}>{s}</button>
                  <input inputMode="numeric" placeholder={cell ? "0" : ""} disabled={!cell} aria-label={`Stock de talla ${s}${t.color ? `, ${t.color}` : ""}`} aria-invalid={flag("sizes") && cell && cell.stock === "" ? true : undefined}
                    value={cell?.stock ?? ""} onChange={(e) => { const stock = e.target.value.replace(/\D/g, "").slice(0, 6); patch(t.key, (x) => ({ ...x, cells: { ...x.cells, [s]: { ...x.cells[s], stock } } })); }} />
                </li>);
            })}</ul>
            {Object.keys(t.cells).length > 0 && (
              <details className="codes"><summary>Códigos de barras ({Object.values(t.cells).filter((c) => c.barcode?.trim()).length} de {Object.keys(t.cells).length})</summary>
                <small>Toca una casilla y escanea: el lector pasa solo a la siguiente.</small>
                {sizesFor(kind, extra, t).filter((s) => t.cells[s]).map((s) => (
                  <label key={s}><span>{s}</span><input value={t.cells[s].barcode ?? ""} maxLength={60} autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label={`Código de barras de talla ${s}${t.color ? `, ${t.color}` : ""}`}
                    onChange={(e) => patch(t.key, (x) => ({ ...x, cells: { ...x.cells, [s]: { ...x.cells[s], barcode: e.target.value } } }))} onKeyDown={nextCode} /></label>))}
              </details>)}
          </div>))}
        <button type="button" className="btn ghost small" onClick={() => setTones((l) => [...l, newTone()])}>Agregar otro color</button>
      </section>

      <section className="pics" aria-labelledby="e-fotos">
        <h2 id="e-fotos" className="req">Fotos</h2>
        {byColor && <small>Al elegir un color, el cliente ve primero sus fotos. La principal es la portada del producto.</small>}
        {groups.map((g) => {
          const own = photos.filter((ph) => !byColor || ph.tone === g.key);
          return (
            <div className="shots" key={g.key} role="group" aria-label={g.name}>
              <label className="upload">{byColor && g.tone?.color && <Swatch hex={g.tone.hex || null} name={g.tone.color} />}<span>{byColor ? g.name : "Agregar fotos"}</span><small>{byColor ? "+ Agregar" : `Hasta ${MAX_PHOTOS}`}</small>
                <input type="file" multiple aria-label={byColor ? `Agregar fotos: ${g.name}` : undefined} accept="image/jpeg,image/png,image/webp,image/avif" aria-invalid={flag("photos")} disabled={photos.length >= MAX_PHOTOS} onChange={(e) => { addPhotos(e.target.files, g.key); e.target.value = ""; }} /></label>
              {own.length > 0 && <div className="photos">{own.map((ph, i) => (
                <figure key={ph.key}><img className="pic" src={ph.url} alt={`${byColor ? `${g.name}, foto` : "Foto"} ${i + 1}`} />
                  {byColor && <select aria-label={`Color de la foto ${i + 1} de ${g.name}`} value={g.key} onChange={(e) => { const tone = e.target.value; setPhotos((l) => l.map((x) => (x === ph ? { ...x, tone } : x))); }}>{groups.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}</select>}
                  <figcaption>{ph === photos[0] ? <b>Principal</b> : <button type="button" className="link" onClick={() => setPhotos((l) => [ph, ...l.filter((x) => x !== ph)])}>Hacer principal</button>}
                    <button type="button" className="link" aria-label={`Quitar foto ${i + 1}${byColor ? ` de ${g.name}` : ""}`} onClick={() => setPhotos((l) => l.filter((x) => x !== ph))}>Quitar</button></figcaption></figure>))}</div>}
            </div>);
        })}
      </section>

      <div className="savebar">
        {p && <button type="button" className="link" disabled={busy} onClick={remove}>Borrar</button>}
        <button className="btn" disabled={busy}>{busy ? "Guardando…" : p ? "Guardar producto" : "Crear producto"}</button>
      </div>
    </form>
  );
}
