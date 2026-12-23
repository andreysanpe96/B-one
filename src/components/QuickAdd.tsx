import { useState, type ReactNode } from "react";
import { maxUnits } from "../lib/pricing";
import { useStore } from "../lib/store";
import type { CatalogItem } from "../lib/types";
import { compareSizes } from "../lib/util";
import { Swatch } from "./Swatch";

/** Precio, colores y compra desde la tarjeta: tocar una talla agrega una unidad. Las agotadas se ven con una X. */
export function QuickAdd({ p, price }: { p: CatalogItem; price: ReactNode }) {
  const { add, setQuantity, cart } = useStore();
  // Un color sin ninguna talla disponible no se muestra.
  const inStock = new Set(p.variants.filter((v) => v.active && v.stock > 0).map((v) => v.color));
  const options = p.variants.filter((v) => v.active && inStock.has(v.color));
  const colors = [...new Map(options.map((v) => [v.color, v])).values()];
  const [picked, setPicked] = useState("");
  const [last, setLast] = useState<{ id: string; full: boolean } | null>(null);

  const color = colors.some((c) => c.color === picked) ? picked : colors[0]?.color;
  const sizes = options.filter((v) => v.color === color).sort((a, b) => compareSizes(a.size, b.size));
  const single = sizes.length === 1 && sizes[0].size === "Única";
  // "US" se escribe una sola vez, en el texto de arriba.
  const us = sizes.length > 0 && sizes.every((v) => v.size.startsWith("US "));
  const inCart = (id: string) => cart.items.find((i) => i.variantId === id)?.quantity ?? 0;
  const units = last ? inCart(last.id) : 0;
  const buy = (v: (typeof options)[number]) => {
    const full = inCart(v.id) >= Math.min(maxUnits(p), v.stock);
    if (!full) add(v.id, 1);
    setLast({ id: v.id, full });
  };
  return (
    <div className="quick">
      <div className="pricerow">
        {price}
        {colors.length === 1 && color !== "Único" && <span role="img" aria-label={`Color ${color}`} title={color}><Swatch hex={colors[0].color_hex} name={color} /></span>}
        {colors.length > 1 && <div className="tones" role="group" aria-label="Color">{colors.map((c) => (
          <button key={c.color} type="button" aria-label={c.color} title={c.color} aria-pressed={c.color === color} onClick={() => { setPicked(c.color); setLast(null); }}><Swatch hex={c.color_hex} name={c.color} /></button>))}</div>}
      </div>
      {sizes.length > 0 && <>
        <div className="hint">
          <span role="status">{!last || units === 0 ? (single ? "Talla única" : `Toca tu talla${us ? " US" : ""}`) : last.full ? "No hay más unidades" : `${units} en el carrito`}</span>
          {last && !last.full && units > 0 && <button type="button" className="link" onClick={() => { setQuantity(last.id, units - 1); setLast(null); }}>Deshacer</button>}
        </div>
        {single ? <button type="button" className="btn small" aria-label={`Agregar al carrito: ${p.name}`} onClick={() => buy(sizes[0])}>Agregar</button> : (
          <div className="options" role="group" aria-label="Agregar al carrito por talla">{sizes.map((v) => (
            <button key={v.id} type="button" className={last?.id === v.id && units > 0 ? "on" : undefined} disabled={v.stock === 0}
              aria-label={v.stock === 0 ? `Talla ${v.size}, agotada` : `Agregar talla ${v.size}`} onClick={() => buy(v)}>{us ? v.size.slice(3) : v.size}</button>))}</div>)}
      </>}
    </div>
  );
}
