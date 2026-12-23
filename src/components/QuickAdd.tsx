import { useEffect, useState, type ReactNode } from "react";
import { photosFor } from "../lib/photos";
import { maxUnits, unitPrice } from "../lib/pricing";
import { useStore } from "../lib/store";
import type { CatalogItem } from "../lib/types";
import { compareSizes, describe } from "../lib/util";
import { CHECK, Icon } from "./Icon";
import { Swatch } from "./Swatch";

/** Precio, colores y compra desde la tarjeta: se elige la talla y el botón agrega una unidad. Las agotadas se ven con una X. */
export function QuickAdd({ p, price, color, onColor }: { p: CatalogItem; price: ReactNode; color: string; onColor: (color: string) => void }) {
  const { add, setQuantity, cart, announce } = useStore();
  // Un color sin ninguna talla disponible no se muestra.
  const inStock = new Set(p.variants.filter((v) => v.active && v.stock > 0).map((v) => v.color));
  const options = p.variants.filter((v) => v.active && inStock.has(v.color));
  const colors = [...new Map(options.map((v) => [v.color, v])).values()];
  const [last, setLast] = useState<{ id: string; full: boolean } | null>(null);
  // El botón se pone verde un momento después de agregar.
  const [done, setDone] = useState(false);
  useEffect(() => {
    setDone(!!last && !last.full);
    const t = setTimeout(() => setDone(false), 2000);
    return () => clearTimeout(t);
  }, [last]);
  const [size, setSize] = useState("");
  const [missing, setMissing] = useState(false);

  const sizes = options.filter((v) => v.color === color).sort((a, b) => compareSizes(a.size, b.size));
  const single = sizes.length === 1 && sizes[0].size === "Única";
  // "US" se escribe una sola vez, en el texto de arriba.
  const us = sizes.length > 0 && sizes.every((v) => v.size.startsWith("US "));
  const chosen = sizes.length === 1 ? sizes[0] : sizes.find((v) => v.size === size && v.stock > 0);
  const inCart = (id: string) => cart.items.find((i) => i.variantId === id)?.quantity ?? 0;
  const units = last ? inCart(last.id) : 0;
  const buy = () => {
    if (!chosen) return setMissing(true);
    const full = inCart(chosen.id) >= Math.min(maxUnits(p), chosen.stock);
    if (!full) {
      add(chosen.id, 1);
      announce({ name: p.name, detail: describe(chosen), path: photosFor(p.images, color)[0]?.path ?? p.image_path, quantity: 1, price: unitPrice(p, 1 + p.variants.reduce((n, v) => n + inCart(v.id), 0)) });
    }
    setLast({ id: chosen.id, full });
  };
  return (
    <div className="quick">
      <div className="pricerow">
        {price}
        {colors.length === 1 && color !== "Único" && <span role="img" aria-label={`Color ${color}`} title={color}><Swatch hex={colors[0].color_hex} name={color} /></span>}
        {colors.length > 1 && <div className="tones" role="group" aria-label="Color">{colors.map((c) => (
          <button key={c.color} type="button" aria-label={c.color} title={c.color} aria-pressed={c.color === color} onClick={() => { onColor(c.color); setLast(null); setMissing(false); }}><Swatch hex={c.color_hex} name={c.color} /></button>))}</div>}
      </div>
      {sizes.length > 0 && <>
        <div className="hint">
          <span role="status" className={missing ? "warn" : undefined}>{missing ? "Elige una talla" : !last || units === 0 ? (single ? "" : `Talla${us ? " US" : ""}`) : last.full ? "No hay más unidades" : `${units} en el carrito`}</span>
          {last && !last.full && units > 0 && <button type="button" className="link" onClick={() => { setQuantity(last.id, units - 1); setLast(null); announce(null); }}>Deshacer</button>}
        </div>
        {!single && (
          <div className="options" role="group" aria-label="Talla">{sizes.map((v) => (
            <button key={v.id} type="button" aria-pressed={v === chosen} disabled={v.stock === 0}
              aria-label={`Talla ${v.size}${v.stock === 0 ? ", agotada" : ""}`} onClick={() => { setSize(v.size); setMissing(false); setLast(null); }}>{us ? v.size.slice(3) : v.size}</button>))}</div>)}
        <button type="button" className={`btn small${done ? " done" : ""}`} aria-label={`Agregar al carrito: ${p.name}`} onClick={buy}>{done ? <><Icon d={CHECK} />Agregado</> : "Agregar"}</button>
      </>}
    </div>
  );
}
