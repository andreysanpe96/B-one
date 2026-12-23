import { useState, type FormEvent } from "react";
import { Quantity } from "../../components/Quantity";
import { Failed, Field, Loading, Picture } from "../../components/ui";
import { photosFor } from "../../lib/photos";
import { CARD, must, supabase } from "../../lib/supabase";
import type { CatalogItem, Order } from "../../lib/types";
import { compareSizes, cop, DEPARTMENTS, likeTerm, useAsync } from "../../lib/util";

type Line = { key: string; variantId: string | null; itemId?: number; name: string; detail: string; image: string | null; qty: number; max: number };

/** Edición de un pedido por aprobar. Los precios, el stock y el total los calcula la base de datos al guardar. */
export function OrderEditor({ order: o, onDone, onCancel }: { order: Order; onDone: (error?: unknown) => void; onCancel: () => void }) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: stock, error, reload } = useAsync(async () => {
    const ids = o.items.flatMap((i) => i.variant_id ?? []);
    const rows = ids.length ? (await must(supabase.from("product_variants").select("id,stock").in("id", ids))) as { id: string; stock: number }[] : [];
    return new Map(rows.map((r) => [r.id, r.stock]));
  }, [o.id]);
  if (error) return <Failed error={error} retry={reload} />;
  if (!stock) return <Loading />;
  // Lo ya pedido está descontado del stock, así que se suma para saber hasta cuánto se puede subir.
  const current = lines ?? o.items.map((i): Line => ({
    key: String(i.id), variantId: i.variant_id, itemId: i.id, name: i.product_name, detail: `${i.brand_name} · ${i.size} · ${i.color}${i.reference ? ` · Ref. ${i.reference}` : ""}`, image: i.image_path,
    qty: i.quantity, max: Math.min(500, i.quantity + (i.variant_id ? stock.get(i.variant_id) ?? 0 : 0)),
  }));
  const add = (p: CatalogItem, variantId: string) => {
    const v = p.variants.find((x) => x.id === variantId)!;
    setLines(current.some((l) => l.variantId === v.id) ? current.map((l) => (l.variantId === v.id ? { ...l, qty: Math.min(l.max, l.qty + 1) } : l))
      : [...current, { key: v.id, variantId: v.id, name: p.name, detail: `${p.brand_name} · ${v.size} · ${v.color}`, image: photosFor(p.images, v.color)[0]?.path ?? p.image_path, qty: 1,
          max: Math.min(500, v.stock + (o.items.find((i) => i.variant_id === v.id)?.quantity ?? 0)) }]);
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    const { error } = await supabase.rpc("edit_order", {
      p_order: o.id,
      p_items: current.map((l) => (l.variantId ? { variant_id: l.variantId, quantity: l.qty } : { item_id: l.itemId })),
      p_shipping: { name: f.name, phone: f.phone, department: f.department, city: f.city, address: f.address, notes: f.notes },
      p_note: f.note,
    });
    setBusy(false);
    onDone(error ?? undefined);
  };
  return (
    <form className="form order" onSubmit={submit}>
      <h2>Productos</h2>
      <ul className="lines">{current.map((l) => (
        <li key={l.key}><Picture path={l.image} alt={l.name} />
          <div><strong>{l.name}</strong><small>{l.detail}</small>
            {l.variantId ? <Quantity value={l.qty} max={l.max} label={`Cantidad de ${l.name}`} onChange={(qty) => setLines(current.map((x) => (x === l ? { ...x, qty } : x)))} onRemove={() => setLines(current.filter((x) => x !== l))} />
              : <small>{l.qty} uds. Esta talla ya no existe: solo puedes conservarla o quitarla. <button type="button" className="link" onClick={() => setLines(current.filter((x) => x !== l))}>Quitar</button></small>}</div>
          <span /></li>))}</ul>
      {current.length === 0 && <p className="warn">El pedido quedó sin productos. Agrega uno o cancela la edición y recházalo.</p>}
      <Finder onAdd={add} />
      <h2>Entrega</h2>
      <Field label="Nombre completo"><input name="name" required minLength={3} maxLength={120} defaultValue={o.customer_name} /></Field>
      <Field label="Celular"><input name="phone" type="tel" required pattern="\+?[0-9 ]{7,20}" title="Solo números y espacios" defaultValue={o.customer_phone} /></Field>
      <Field label="Departamento"><select name="department" required defaultValue={o.department}>{[...new Set([o.department, ...DEPARTMENTS])].map((d) => <option key={d}>{d}</option>)}</select></Field>
      <Field label="Ciudad o municipio"><input name="city" required minLength={2} maxLength={80} defaultValue={o.city} /></Field>
      <Field label="Dirección"><input name="address" required minLength={5} maxLength={200} defaultValue={o.address} /></Field>
      <Field label="Notas de entrega"><textarea name="notes" rows={2} maxLength={500} defaultValue={o.notes} /></Field>
      <Field label="Mensaje para el cliente (opcional)" hint="Queda en el historial del pedido. Acuerda los cambios con el cliente antes de guardar."><textarea name="note" rows={2} maxLength={500} /></Field>
      <p className="muted">Si cambias las cantidades de un producto, se cobra a su precio actual.</p>
      <div className="actions"><button className="btn" disabled={busy || current.length === 0}>{busy ? "Guardando…" : "Guardar cambios"}</button><button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}

function Finder({ onAdd }: { onAdd: (p: CatalogItem, variantId: string) => void }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const { data, error } = useAsync(async () => q ? (await must(supabase.from("catalog").select(CARD).ilike("search_text", likeTerm(q)).gt("stock", 0).order("name").limit(8))) as CatalogItem[] : null, [q]);
  return (
    <div className="panel form">
      <div className="inline"><Field label="Agregar un producto"><input type="search" value={text} maxLength={60} placeholder="Nombre o referencia" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setQ(text.trim()); } }} /></Field>
        <button type="button" className="btn ghost" onClick={() => setQ(text.trim())}>Buscar</button></div>
      {error ? <Failed error={error} /> : data && (data.length === 0 ? <p role="status">No encontramos productos con stock.</p> : <ul className="found">{data.map((p) => <Found key={p.id} p={p} onAdd={onAdd} />)}</ul>)}
    </div>
  );
}

function Found({ p, onAdd }: { p: CatalogItem; onAdd: (p: CatalogItem, variantId: string) => void }) {
  const options = p.variants.filter((v) => v.active && v.stock > 0).sort((a, b) => a.color.localeCompare(b.color) || compareSizes(a.size, b.size));
  const [id, setId] = useState(options[0]?.id ?? "");
  if (!options.length) return null;
  return (
    <li><span><b>{p.name}</b><small>{p.reference && `Ref. ${p.reference} · `}{p.brand_name} · {cop(p.final_price_cop)}</small></span>
      <select aria-label={`Talla y color de ${p.name}`} value={id} onChange={(e) => setId(e.target.value)}>{options.map((v) => <option key={v.id} value={v.id}>{v.size} · {v.color} ({v.stock})</option>)}</select>
      <button type="button" className="btn small" onClick={() => onAdd(p, id)}>Agregar</button></li>
  );
}
