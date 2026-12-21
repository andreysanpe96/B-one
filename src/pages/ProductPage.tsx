import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Failed, Loading, Picture, Price } from "../components/ui";
import { useStore } from "../lib/store";
import { supabase } from "../lib/supabase";
import type { Brand, Product, ProductImage, Variant } from "../lib/types";
import { compareSizes, useAsync, useTitle } from "../lib/util";
import { NotFound } from "./NotFound";

type Full = Product & { brand: Pick<Brand, "name" | "slug">; images: ProductImage[]; variants: Variant[] };

export function ProductPage() {
  const { slug = "" } = useParams();
  const { add, cart } = useStore();
  const { data: p, error, loading, reload } = useAsync(async () => {
    const { data, error } = await supabase.from("products")
      .select("*, brand:brands(name,slug), images:product_images(id,path,position), variants:product_variants(*)")
      .eq("slug", slug).eq("active", true).order("position", { referencedTable: "product_images" }).maybeSingle();
    if (error) throw error;
    return data as Full | null;
  }, [slug]);
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [photo, setPhoto] = useState(0);
  const [msg, setMsg] = useState("");
  useTitle(p?.name);

  const variants = p?.variants.filter((v) => v.active) ?? [];
  const colors = [...new Map(variants.map((v) => [v.color, v])).values()];
  const sizes = variants.filter((v) => v.color === color).sort((a, b) => compareSizes(a.size, b.size));
  useEffect(() => { setColor(colors[0]?.color ?? ""); setPhoto(0); setMsg(""); }, [p?.id]);
  useEffect(() => { setSize(sizes.length === 1 ? sizes[0].size : ""); }, [color, p?.id]);

  if (error) return <Failed error={error} retry={reload} />;
  if (loading && !p) return <Loading />;
  if (!p) return <NotFound />;

  const chosen = sizes.find((v) => v.size === size);
  const inCart = cart.items.find((i) => i.variantId === chosen?.id)?.quantity ?? 0;
  const limit = Math.min(10, chosen?.stock ?? 0);
  const soldOut = variants.every((v) => v.stock === 0);
  const buy = () => {
    if (!chosen) return setMsg("Elige una talla.");
    if (inCart >= limit) return setMsg("Ya tienes en el carrito todas las unidades disponibles.");
    add(chosen.id, 1);
    setMsg("Agregado al carrito.");
  };
  return (
    <div className="page product">
      <div className="gallery">
        <Picture path={p.images[photo]?.path} alt={p.name} className="main" />
        {p.images.length > 1 && <div className="thumbs">{p.images.map((im, i) => (
          <button key={im.id} aria-label={`Foto ${i + 1}`} aria-pressed={i === photo} onClick={() => setPhoto(i)}><Picture path={im.path} alt="" /></button>))}</div>}
      </div>
      <div className="info">
        <Link to={`/marca/${p.brand.slug}`}>{p.brand.name}</Link>
        <h1>{p.name}</h1>
        <Price list={p.price_cop} final={p.final_price_cop} discount={p.discount_percent} />
        {colors.length > 0 && !(colors.length === 1 && color === "Único") && (
          <fieldset><legend>Color: {color}</legend><div className="options">{colors.map((c) => (
            <button key={c.color} type="button" aria-pressed={c.color === color} onClick={() => { setColor(c.color); setMsg(""); }}>
              {c.color_hex && <svg className="dot" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4.5" fill={c.color_hex} /></svg>}{c.color}</button>))}</div></fieldset>)}
        {sizes.length > 0 && <fieldset><legend>Talla{size && `: ${size}`}</legend><div className="options">{sizes.map((v) => (
          <button key={v.id} type="button" disabled={v.stock === 0} aria-pressed={v.size === size} onClick={() => { setSize(v.size); setMsg(""); }}>{v.size}</button>))}</div></fieldset>}
        {chosen && chosen.stock > 0 && chosen.stock <= 3 && <p className="last">Quedan {chosen.stock}</p>}
        <button className="btn big" disabled={soldOut} onClick={buy}>{soldOut ? "Agotado" : "Agregar al carrito"}</button>
        <p role="status" className="added">{msg} {inCart > 0 && <Link to="/carrito">Ver carrito</Link>}</p>
        {p.description && <p className="desc">{p.description}</p>}
      </div>
    </div>
  );
}
