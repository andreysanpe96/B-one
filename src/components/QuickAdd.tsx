import { useState } from "react";
import { Link } from "react-router-dom";
import { maxUnits } from "../lib/pricing";
import { useStore } from "../lib/store";
import type { CatalogItem } from "../lib/types";
import { compareSizes } from "../lib/util";

const Dot = ({ hex }: { hex: string | null }) =>
  <svg className="dot" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4.5" fill={hex ?? "#fff"} /></svg>;

/** Color, talla y compra desde la tarjeta. Solo muestra lo que tiene stock. */
export function QuickAdd({ p }: { p: CatalogItem }) {
  const { add, cart } = useStore();
  const options = p.variants.filter((v) => v.active && v.stock > 0);
  const colors = [...new Map(options.map((v) => [v.color, v])).values()];
  const [picked, setPicked] = useState("");
  const [size, setSize] = useState("");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  if (options.length === 0) return null;

  const color = colors.some((c) => c.color === picked) ? picked : colors[0].color;
  const sizes = options.filter((v) => v.color === color).sort((a, b) => compareSizes(a.size, b.size));
  const chosen = sizes.length === 1 ? sizes[0] : sizes.find((v) => v.size === size);
  const buy = () => {
    if (!chosen) return setMsg({ text: "Elige una talla.", ok: false });
    const inCart = cart.items.find((i) => i.variantId === chosen.id)?.quantity ?? 0;
    if (inCart >= Math.min(maxUnits(p), chosen.stock)) return setMsg({ text: "Ya tienes en el carrito todas las unidades disponibles.", ok: false });
    add(chosen.id, 1);
    setMsg({ text: "Agregado al carrito.", ok: true });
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
        <div className="options" role="group" aria-label="Talla">{sizes.map((v) => (
          <button key={v.id} type="button" aria-label={`Talla ${v.size}`} aria-pressed={v === chosen} onClick={() => { setSize(v.size); setMsg(null); }}>{v.size}</button>))}</div>)}
      <button type="button" className="btn small" aria-label={`Agregar al carrito: ${p.name}`} onClick={buy}>Agregar al carrito</button>
      <p role="status">{msg && <>{msg.text} {msg.ok && <Link to="/carrito">Ver carrito</Link>}</>}</p>
    </div>
  );
}
