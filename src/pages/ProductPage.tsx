import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Carousel } from "../components/Carousel";
import { Failed, Loading, Picture, Price } from "../components/ui";
import { Quantity } from "../components/Quantity";
import { Swatch } from "../components/Swatch";
import { firstColor, photosFor } from "../lib/photos";
import { maxUnits, unitPrice, wholesaleOf } from "../lib/pricing";
import { finalRef } from "../lib/sizes";
import { useStore } from "../lib/store";
import { CARD, must, supabase } from "../lib/supabase";
import type { Brand, CatalogItem, Product, ProductImage, Variant } from "../lib/types";
import { compareSizes, cop, describe, useAsync, useTitle } from "../lib/util";
import { NotFound } from "./NotFound";

type Full = Product & { brand: Pick<Brand, "name" | "slug">; images: ProductImage[]; variants: Variant[] };

export function ProductPage() {
  const { slug = "" } = useParams();
  const { add, cart, announce } = useStore();
  const { data: p, error, loading, reload } = useAsync(async () => {
    const { data, error } = await supabase.from("products")
      .select("*, brand:brands(name,slug), images:product_images(id,path,position,color), variants:product_variants(*)")
      .eq("slug", slug).eq("active", true).maybeSingle();
    if (error) throw error;
    return data as Full | null;
  }, [slug]);
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [qty, setQty] = useState(1);
  const [photo, setPhoto] = useState(0);
  const [msg, setMsg] = useState("");
  useTitle(p?.name);

  const variants = p?.variants.filter((v) => v.active) ?? [];
  const colors = [...new Map(variants.map((v) => [v.color, v])).values()];
  const sizes = variants.filter((v) => v.color === color).sort((a, b) => compareSizes(a.size, b.size));
  useEffect(() => { setColor(p ? firstColor(p.images, p.variants) : ""); setPhoto(0); setMsg(""); setQty(1); }, [p?.id]);
  useEffect(() => { setSize(sizes.length === 1 ? sizes[0].size : ""); setPhoto(0); }, [color, p?.id]);

  if (error) return <Failed error={error} retry={reload} />;
  if (loading && !p) return <Loading />;
  if (!p) return <NotFound />;

  const photos = photosFor(p.images, color);
  const reference = finalRef(p.reference, sizes[0]?.color_ref);
  const chosen = sizes.find((v) => v.size === size);
  const inCart = cart.items.find((i) => i.variantId === chosen?.id)?.quantity ?? 0;
  const limit = Math.min(maxUnits(p), chosen?.stock ?? 0);
  const wholesale = wholesaleOf(p);
  // Unidades de este producto con las del carrito, de cualquier talla o color.
  const units = qty + cart.items.reduce((n, i) => n + (p.variants.some((v) => v.id === i.variantId) ? i.quantity : 0), 0);
  const soldOut = variants.every((v) => v.stock === 0);
  const buy = () => {
    if (!chosen) return setMsg("Elige una talla.");
    if (inCart >= limit) return setMsg("Ya tienes en el carrito todas las unidades disponibles.");
    const n = Math.min(qty, limit - inCart);
    add(chosen.id, n);
    announce({ name: p.name, detail: describe(chosen), path: photos[0]?.path, quantity: n, price: unitPrice(p, units - qty + n) });
    setQty(1);
    setMsg(n < qty ? `Agregamos ${n}: es lo máximo disponible en esa talla.` : n === 1 ? "Agregado al carrito." : `Agregamos ${n} unidades al carrito.`);
  };
  return (
    <>
    <div className="page product">
      <div className="gallery">
        <Picture path={(photos[photo] ?? photos[0])?.path} alt={color && color !== "Único" ? `${p.name}, ${color}` : p.name} className="main" />
        {photos.length > 1 && <div className="thumbs">{photos.map((im, i) => (
          <button key={im.id} aria-label={`Foto ${i + 1}`} aria-pressed={i === photo} onClick={() => setPhoto(i)}><Picture path={im.path} alt="" /></button>))}</div>}
      </div>
      <div className="info">
        <div><Link to={`/marca/${p.brand.slug}`}>{p.brand.name}</Link><h1>{p.name}</h1>{reference && <small>Ref. {reference}</small>}</div>
        <Price list={p.price_cop} final={p.final_price_cop} discount={p.discount_percent} />
        {colors.length > 0 && !(colors.length === 1 && color === "Único") && (
          <fieldset><legend>Color: {color}</legend><div className="options">{colors.map((c) => (
            <button key={c.color} type="button" aria-pressed={c.color === color} onClick={() => { setColor(c.color); setMsg(""); }}>
              {c.color !== "Único" && <Swatch hex={c.color_hex} name={c.color} />}{c.color}</button>))}</div></fieldset>)}
        {sizes.some((v) => v.size !== "Única") && <fieldset><legend>Talla{size && `: ${size}`}</legend><div className="options">{sizes.map((v) => (
          <button key={v.id} type="button" disabled={v.stock === 0} aria-label={`Talla ${v.size}${v.stock === 0 ? ", agotada" : ""}`} aria-pressed={v.size === size} onClick={() => { setSize(v.size); setMsg(""); }}>{v.size}</button>))}</div></fieldset>}
        {chosen && chosen.stock > 0 && chosen.stock <= 3 && <p className="last">Quedan {chosen.stock}</p>}
        {wholesale && <div className="bulk"><strong>Al por mayor: {cop(wholesale.price)} c/u</strong>
          <p>Desde {wholesale.min} unidades. Puedes combinar tallas y colores.{!soldOut && units >= wholesale.min && ` Con ${units} unidades ya tienes este precio.`}</p></div>}
        {!soldOut && <div><Quantity value={qty} max={chosen ? Math.max(1, limit - inCart) : maxUnits(p)} label="Cantidad" onChange={(n) => { setQty(n); setMsg(""); }} />
          {qty > 1 && <p className="terms">{qty} × {cop(unitPrice(p, units))} = {cop(unitPrice(p, units) * qty)}</p>}</div>}
        <button className="btn big" disabled={soldOut} onClick={buy}>{soldOut ? "Agotado" : "Agregar al carrito"}</button>
        <p role="status" className="added">{msg} {inCart > 0 && <Link to="/carrito">Ver carrito</Link>}</p>
        {p.description && <div className="desc"><h2>Descripción</h2><p>{p.description}</p></div>}
        <p className="terms">No pagas ahora. Revisamos tu pedido y te escribimos para acordar el pago y la entrega. <Link to="/terminos">Cambios y garantía</Link></p>
      </div>
    </div>
    <More key={p.id} id={p.id} brand={p.brand} />
    </>
  );
}

/** Si falla la consulta no se muestra nada: es un complemento de la página. */
function More({ id, brand }: { id: string; brand: Pick<Brand, "name" | "slug"> }) {
  const { data } = useAsync(async () => await must(supabase.from("catalog").select(CARD).eq("active", true).eq("brand_slug", brand.slug).neq("id", id)
    .order("featured", { ascending: false }).order("created_at", { ascending: false }).limit(12)) as CatalogItem[], [id]);
  if (!data?.length) return null;
  return (
    <section className="band fog" aria-labelledby="h-mas">
      <div className="bandhead"><h2 id="h-mas">Más de {brand.name}</h2><Link to={`/marca/${brand.slug}`}>Ver toda la marca</Link></div>
      <Carousel items={data} label={`Más de ${brand.name}`} />
    </section>
  );
}
