import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Quantity } from "../../components/Quantity";
import { Failed, Field, Message, Picture } from "../../components/ui";
import { cleanCode, validCode } from "../../lib/barcode";
import { photosFor } from "../../lib/photos";
import { finalRef } from "../../lib/sizes";
import { errorText, must, supabase } from "../../lib/supabase";
import type { ProductImage, Variant } from "../../lib/types";
import { compareSizes, likeTerm, useAsync } from "../../lib/util";
import { PANEL } from "../../lib/paths";

const Scanner = lazy(() => import("../../components/Scanner"));

type Info = { id: string; productId: string; name: string; detail: string; image: string | null; stock: number };
type Line = Info & { code: string; qty: number };
type Row = Pick<Variant, "id" | "size" | "color" | "color_ref" | "stock"> & { product: { id: string; name: string; reference: string | null; brand: { name: string }; images: Omit<ProductImage, "id">[] } };

const KEY = "bone-escaneo";
const readLines = (): Line[] => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as Line[]; } catch { return []; } };
const FIELDS = "id,size,color,color_ref,stock,product:products(id,name,reference,brand:brands(name),images:product_images(path,position,color))";
const infoOf = (v: Row): Info => ({
  id: v.id, productId: v.product.id, name: v.product.name, stock: v.stock, image: photosFor(v.product.images, v.color)[0]?.path ?? null,
  detail: [v.product.brand.name, v.size, v.color, finalRef(v.product.reference, v.color_ref) && `Ref. ${finalRef(v.product.reference, v.color_ref)}`].filter(Boolean).join(" · "),
});

/** Entrada de inventario: cada lectura cuenta una unidad y al final se suma todo al stock. */
export function AdminScan() {
  const [lines, setLines] = useState(readLines);
  const [camera, setCamera] = useState(false);
  const [text, setText] = useState("");
  const [unknown, setUnknown] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Las lecturas se atienden en orden, aunque lleguen más rápido que las respuestas.
  const queue = useRef(Promise.resolve());
  const now = useRef({ lines, unknown });
  now.current = { lines, unknown };
  const keep = (l: Line[]) => { now.current.lines = l; setLines(l); };
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* sin almacenamiento */ } }, [lines]);

  const count = (code: string, info: Info) => {
    const l = now.current.lines, had = l.find((x) => x.id === info.id);
    keep([{ ...info, code, stock: had?.stock ?? info.stock, qty: Math.min(999, (had?.qty ?? 0) + 1) }, ...l.filter((x) => x !== had)]);
    setMsg({ kind: "ok", text: `${info.name}: ${Math.min(999, (had?.qty ?? 0) + 1)}` });
  };
  const handle = async (raw: string) => {
    const code = cleanCode(raw);
    if (!code || now.current.unknown) return;
    if (!validCode(code)) return setMsg({ kind: "error", text: `“${code.slice(0, 48)}” no es un código de barras válido.` });
    const had = now.current.lines.find((x) => x.code === code);
    if (had) return count(code, had);
    try {
      const { data, error } = await supabase.from("product_variants").select(FIELDS).eq("barcode", code).maybeSingle();
      if (error) throw error;
      if (data) count(code, infoOf(data as unknown as Row));
      else { now.current.unknown = code; setUnknown(code); setMsg(null); }
    } catch (err) { setMsg({ kind: "error", text: `${errorText(err)} No se contó el código ${code}.` }); }
  };
  const scan = (raw: string) => { queue.current = queue.current.then(() => handle(raw)); };
  const back = () => { if (window.matchMedia("(hover: hover)").matches) input.current?.focus(); };
  const submit = (e: FormEvent) => { e.preventDefault(); scan(text); setText(""); back(); };
  const assigned = (info: Info) => { const code = unknown; now.current.unknown = ""; setUnknown(""); count(code, info); setTimeout(back); };
  const total = lines.reduce((n, l) => n + l.qty, 0);

  const save = async () => {
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.rpc("receive_stock", { p_items: lines.map((l) => ({ id: l.id, expected: l.stock, add: l.qty })) });
    if (!error) { keep([]); setMsg({ kind: "ok", text: `Listo: se sumaron ${data as number} ${data === 1 ? "unidad" : "unidades"} al stock.` }); }
    else {
      setMsg({ kind: "error", text: errorText(error) });
      // Trae el stock actual para que se vea antes de volver a guardar.
      const { data: fresh } = await supabase.from("product_variants").select("id,stock").in("id", lines.map((l) => l.id));
      if (fresh) keep(now.current.lines.flatMap((l) => { const f = (fresh as { id: string; stock: number }[]).find((x) => x.id === l.id); return f ? [{ ...l, stock: f.stock }] : []; }));
    }
    setBusy(false); back();
  };

  return (
    <div className="page scan">
      <h1>Escanear</h1>
      <p className="muted">Cada lectura cuenta una unidad que llegó. El stock solo cambia cuando tocas “Sumar al stock”.</p>
      <form className="join" onSubmit={submit}>
        <Field label="Código de barras"><input ref={input} value={text} maxLength={60} autoComplete="off" autoCapitalize="off" spellCheck={false} autoFocus={window.matchMedia("(hover: hover)").matches} placeholder="Escanea con el lector o escríbelo" onChange={(e) => setText(e.target.value)} /></Field>
        <button className="btn ghost">Agregar a la lista</button>
      </form>
      {camera ? <Suspense fallback={<p role="status">Abriendo la cámara…</p>}><Scanner onCode={scan} onClose={() => setCamera(false)} /></Suspense>
        : <button type="button" className="btn" onClick={() => setCamera(true)}>Usar la cámara</button>}
      {msg && <Message kind={msg.kind}>{msg.text}</Message>}
      {unknown && <Assign code={unknown} onDone={assigned} onCancel={() => { now.current.unknown = ""; setUnknown(""); setTimeout(back); }} />}
      {lines.length > 0 && <>
        <h2>Por sumar</h2>
        <ul className="lines">{lines.map((l) => (
          <li key={l.id}><Picture path={l.image} alt="" />
            <div><strong><Link to={`${PANEL}/productos/${l.productId}`}>{l.name}</Link></strong><small>{l.detail}</small><small>Stock: {l.stock} → <b>{l.stock + l.qty}</b></small>
              <Quantity value={l.qty} max={999} label={`Unidades de ${l.name}`} onChange={(qty) => keep(lines.map((x) => (x === l ? { ...x, qty } : x)))} onRemove={() => keep(lines.filter((x) => x !== l))} /></div>
            <span /></li>))}</ul>
        <div className="savebar"><button type="button" className="btn" disabled={busy || !!unknown} onClick={save}>{busy ? "Guardando…" : `Sumar al stock (${total})`}</button></div>
      </>}
    </div>
  );
}

type Found = { id: string; name: string; reference: string | null; brand: { name: string }; variants: Variant[]; images: Omit<ProductImage, "id">[] };

/** Código que la tienda no conoce: se le dice de qué producto, talla y color es. */
function Assign({ code, onDone, onCancel }: { code: string; onDone: (info: Info) => void; onCancel: () => void }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { data, error: failed } = useAsync(async () => {
    if (!q) return null;
    const hits = (await must(supabase.from("catalog").select("id").ilike("search_text", likeTerm(q)).order("name").limit(8))) as { id: string }[];
    return hits.length ? (await must(supabase.from("products").select("id,name,reference,brand:brands(name),variants:product_variants(*),images:product_images(path,position,color)").in("id", hits.map((h) => h.id)).order("name"))) as unknown as Found[] : [];
  }, [q]);
  const pick = async (p: Found, v: Variant) => {
    if (v.barcode && !window.confirm(`Esa talla ya tiene el código ${v.barcode}. ¿Reemplazarlo por ${code}?`)) return;
    setBusy(true); setError("");
    const { error } = await supabase.rpc("set_barcode", { p_variant: v.id, p_barcode: code });
    if (error) { setError(errorText(error)); setBusy(false); return; }
    onDone(infoOf({ ...v, product: p }));
  };
  return (
    <section className="panel form" aria-labelledby="h-nuevo-codigo">
      <h2 id="h-nuevo-codigo">El código {code} es nuevo</h2>
      <p>Busca a qué producto pertenece. Queda guardado y la próxima vez se reconoce solo.</p>
      <form className="join" onSubmit={(e) => { e.preventDefault(); setQ(text.trim()); }}>
        <Field label="Producto"><input type="search" autoFocus value={text} maxLength={60} placeholder="Nombre o referencia" onChange={(e) => setText(e.target.value)} /></Field>
        <button className="btn ghost">Buscar</button>
      </form>
      {error && <p className="warn" role="alert">{error}</p>}
      {failed ? <Failed error={failed} /> : data && (data.length === 0 ? <p role="status">No encontramos ese producto. <Link to={`${PANEL}/productos/nuevo`}>Crear producto</Link></p>
        : <ul className="found">{data.map((p) => <Option key={p.id} p={p} busy={busy} onPick={pick} />)}</ul>)}
      <button type="button" className="link" onClick={onCancel}>Omitir este código</button>
    </section>
  );
}

function Option({ p, busy, onPick }: { p: Found; busy: boolean; onPick: (p: Found, v: Variant) => void }) {
  const options = [...p.variants].sort((a, b) => a.color.localeCompare(b.color) || compareSizes(a.size, b.size));
  const [id, setId] = useState((options.find((v) => !v.barcode) ?? options[0])?.id ?? "");
  const chosen = options.find((v) => v.id === id);
  if (!chosen) return null;
  return (
    <li><span><b>{p.name}</b><small>{p.reference && `Ref. ${p.reference} · `}{p.brand.name}</small></span>
      <select aria-label={`Talla y color de ${p.name}`} value={id} onChange={(e) => setId(e.target.value)}>{options.map((v) => <option key={v.id} value={v.id}>{v.size} · {v.color}{v.barcode ? " (ya tiene código)" : ""}</option>)}</select>
      <button type="button" className="btn small" disabled={busy} onClick={() => onPick(p, chosen)}>Es este</button></li>
  );
}
