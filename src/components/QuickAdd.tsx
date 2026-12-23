import { useState } from "react";
import { Link } from "react-router-dom";
import { maxUnits } from "../lib/pricing";
import { useStore } from "../lib/store";
import type { CatalogItem } from "../lib/types";
import { compareSizes } from "../lib/util";
import { Quantity } from "./Quantity";

const Dot = ({ hex }: { hex: string | null }) =>
  <svg className="dot" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4.5" fill={hex ?? "#fff"} /></svg>;

/** Color, talla y compra desde la tarjeta. Las tallas agotadas se ven con una X. */
export function QuickAdd({ p }: { p: CatalogItem }) {
  const { add, cart } = useStore();
  // Un color sin ninguna talla disponible no se muestra.
  const inStock = new Set(p.variants.filter((v) => v.active && v.stock > 0).map((v) => v.color));
  const options = p.variants.filter((v) => v.active && inStock.has(v.color));
  const colors = [...new Map(options.map((v) => [v.color, v])).values()];
  const [picked, setPicked] = useState("");
  const [size, setSize] = useState("");
  const [qty, setQty] = useState(1);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  if (options.length === 0) return null;

  const color = colors.some((c) => c.color === picked) ? picked : colors[0].color;
  const sizes = options.filter((v) => v.color === color).sort((a, b) => compareSizes(a.size, b.size));
  const available = sizes.filter((v) => v.stock > 0);
  const chosen = sizes.length === 1 ? available[0] : available.find((v) => v.size === size);
  // Unidades que aún se pueden agregar de una talla, descontando las del carrito.
  const left = (v: (typeof options)[number]) => Math.min(maxUnits(p), v.stock) - (cart.items.find((i) => i.variantId === v.id)?.quantity ?? 0);
  const max = Math.max(1, ...(chosen ? [chosen] : available).map(left));
  const count = Math.min(qty, max);
  const buy = () => {
    if (!chosen) return setMsg({ text: "Elige una talla.", ok: false });
    if (left(chosen) < 1) return setMsg({ text: "Ya tienes en el carrito todas las unidades disponibles.", ok: false });
    add(chosen.id, count);
    setQty(1);
    setMsg({ text: count === 1 ? "Agregado al carrito." : `Agregamos ${count} unidades.`, ok: true });
  };
  return (
    <div className="quick">
      {!(colors.length === 1 && color === "Único") && (
        <div className="tones" role="group" aria-label="Color">
          {colors.length === 1 ? <Dot hex={colors[0].color_hex} /> : colors.map((c) => (
            <button key={c.color} type="button" aria-label={c.color} title={c.color} aria-pressed={c.color === color} onClick={() => { setPicked(c.color); setMsg(null); }}><Dot hex={c.color_hex} /></button>))}
          <span>{color}</span>
        </div>)}
      {sizes.length === 1 && sizes[0].size === "Única" ? <span>Talla única</span> : (
        <div className="row"><b aria-hidden="true">Talla</b><div className="options" role="group" aria-label="Talla">{sizes.map((v) => (
          <button key={v.id} type="button" disabled={v.stock === 0} aria-label={`Talla ${v.size}${v.stock === 0 ? ", agotada" : ""}`} aria-pressed={v === chosen} onClick={() => { setSize(v.size); setMsg(null); }}>{v.size}</button>))}</div></div>)}
      <div className="row"><b aria-hidden="true">Cantidad</b><Quantity value={count} max={max} label={`Cantidad de ${p.name}`} onChange={(n) => { setQty(n); setMsg(null); }} /></div>
      <button type="button" className="btn small" aria-label={`Agregar al carrito: ${p.name}`} onClick={buy}>Agregar al carrito</button>
      <p role="status">{msg && <>{msg.text} {msg.ok && <Link to="/carrito">Ver carrito</Link>}</>}</p>
    </div>
  );
}
