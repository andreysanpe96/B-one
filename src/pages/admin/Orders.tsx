import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Empty, Failed, Field, Loading, Message, OrderDetail, PaidPill, StatusPill } from "../../components/ui";
import { Modal } from "../../components/Modal";
import { fetchOrder } from "../../lib/orders";
import { errorText, must, supabase } from "../../lib/supabase";
import type { Order, OrderStatus } from "../../lib/types";
import { cop, date, NEXT, PAYABLE, STATUS, useAsync, waLink } from "../../lib/util";
import { NotFound } from "../NotFound";
import { OrderEditor } from "./OrderEditor";
import { PANEL } from "../../lib/paths";

const PAGE = 50;
const LABEL: Record<string, string> = { ...STATUS, "por-cobrar": "Por cobrar", todos: "Todos" };
/** Filtros por etapa. Los del primer grupo piden hacer algo y por eso muestran cuántos hay. */
const TODO = ["pendiente", "por-cobrar", "aprobado", "preparando"];
const STAGES: [string, string[]][] = [["Por atender", TODO], ["Enviados", ["enviado", "entregado"]], ["Sin venta", ["rechazado", "cancelado"]], ["Historial", ["todos"]]];
export function AdminOrders({ onRefresh }: { onRefresh: () => void }) {
  const [params, setParams] = useSearchParams();
  const raw = params.get("estado") ?? "pendiente";
  const status = raw in LABEL ? raw : "pendiente";
  const [limit, setLimit] = useState(PAGE);
  const { data, error, reload } = useAsync(async () => {
    let q = supabase.from("orders").select("id,number,status,total_cop,created_at,customer_name,city,paid_at");
    if (status === "por-cobrar") q = q.in("status", PAYABLE).is("paid_at", null);
    else if (status !== "todos") q = q.eq("status", status);
    return (await must(q.order("created_at", { ascending: false }).limit(limit))) as Order[];
  }, [status, limit]);
  const counts = useAsync(async () => Object.fromEntries(await Promise.all(TODO.map(async (k) => {
    const q = supabase.from("orders").select("id", { count: "exact", head: true });
    return [k, (await (k === "por-cobrar" ? q.in("status", PAYABLE).is("paid_at", null) : q.eq("status", k))).count ?? 0] as const;
  }))), []);
  const choose = (k: string) => { setLimit(PAGE); setParams({ estado: k }); };
  return (
    <div className="page">
      <div className="pagehead"><h1>Pedidos</h1><button className="btn small ghost" onClick={() => { reload(); counts.reload(); onRefresh(); }}>Actualizar</button></div>
      <div className="stages">{STAGES.map(([title, keys]) => (
        <div key={title} role="group" aria-label={title}><p aria-hidden="true">{title}</p>
          <div className="chips">{keys.map((k) => <button key={k} aria-pressed={k === status} onClick={() => choose(k)}>{LABEL[k]}{!!counts.data?.[k] && <b>{counts.data[k]}</b>}</button>)}</div></div>))}
      </div>
      <div className="stagepick"><Field label="Ver pedidos"><select value={status} onChange={(e) => choose(e.target.value)}>{STAGES.map(([title, keys]) => (
        <optgroup key={title} label={title}>{keys.map((k) => <option key={k} value={k}>{LABEL[k]}{counts.data?.[k] ? ` (${counts.data[k]})` : ""}</option>)}</optgroup>))}</select></Field></div>
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : data.length === 0 ? <Empty title={status === "todos" ? "Aún no hay pedidos" : `No hay pedidos en “${LABEL[status]}”`} /> :
        <ul className="rows">{data.map((o) => (
          <li key={o.id}><Link to={`${PANEL}/pedidos/${o.id}`}><b>#{o.number}</b><span>{o.customer_name}<small>{o.city} · {date(o.created_at)}</small></span><StatusPill s={o.status} /><PaidPill o={o} /><b>{cop(o.total_cop)}</b></Link></li>))}</ul>}
      {data && data.length >= limit && <button className="btn ghost" onClick={() => setLimit(limit + PAGE)}>Cargar más</button>}
    </div>
  );
}

const ACTION: Record<OrderStatus, string> = {
  pendiente: "", aprobado: "Aprobar pedido", preparando: "Pasar a preparación", enviado: "Marcar como enviado",
  entregado: "Marcar como entregado", rechazado: "Rechazar", cancelado: "Cancelar pedido",
};
type Notice = { id: number; channel: string; audience: string; status: string; last_error: string | null };

export function AdminOrder({ onChange }: { onChange: () => void }) {
  const { id = "" } = useParams();
  const [note, setNote] = useState("");
  const [shipping, setShipping] = useState("");
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<{ error?: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const { data: o, error, loading, reload } = useAsync(() => fetchOrder(id), [id]);
  const notices = useAsync(async () => (await must(supabase.from("notifications").select("id,channel,audience,status,last_error").eq("order_id", id).order("id"))) as Notice[], [id, o?.status]);
  if (error) return <Failed error={error} retry={reload} />;
  if (loading && !o) return <Loading />;
  if (!o) return <NotFound />;

  const needsShipping = o.status === "pendiente" && o.shipping_cop === null;
  const move = async (s: OrderStatus) => {
    if (s === "aprobado" && needsShipping && !/^\d+$/.test(shipping)) return setMsg({ kind: "error", text: "Escribe el costo de envío (0 si es gratis)." });
    if ((s === "rechazado" || s === "cancelado") && !window.confirm(`¿${ACTION[s]} #${o.number}? El stock se repondrá y el cliente recibirá un aviso.`)) return;
    if (s === "enviado" && !o.paid_at && !window.confirm(`El pedido #${o.number} sigue pendiente de pago. ¿Marcarlo como enviado de todas formas?`)) return;
    setBusy(true);
    const { error } = await supabase.rpc("update_order_status", { p_order: o.id, p_status: s, p_note: note, p_shipping_cop: s === "aprobado" && needsShipping ? Number(shipping) : null });
    setMsg(error ? { kind: "error", text: errorText(error) } : { kind: "ok", text: `Pedido ${STATUS[s].toLowerCase()}.` });
    if (!error) { setNote(""); onChange(); }
    setBusy(false); reload();
  };
  const pay = async (paid: boolean) => {
    if (!paid && !window.confirm(`¿Quitar la marca de pagado del pedido #${o.number}?`)) return;
    setBusy(true);
    const { error } = await supabase.rpc("set_order_paid", { p_order: o.id, p_paid: paid });
    setMsg(error ? { kind: "error", text: errorText(error) } : { kind: "ok", text: paid ? "Pago confirmado." : "Pedido pendiente de pago." });
    setBusy(false); reload();
  };
  const ended = o.status === "cancelado" || o.status === "rechazado";
  const phone = o.customer_phone.replace(/\D/g, "");
  return (
    <div className="page split">
      <div>
        <Link to={`${PANEL}/pedidos`}>Volver a pedidos</Link>
        <h1>Pedido #{o.number}</h1><StatusPill s={o.status} /> <PaidPill o={o} />
        {o.status === "pendiente" && !editing && <p><button className="btn small ghost" onClick={() => setEditing(true)}>Editar pedido</button></p>}
        {editing && o.status === "pendiente"
          ? <OrderEditor order={o} onCancel={() => setEditing(false)} onDone={(error) => { setSaved({ error }); if (!error) { setEditing(false); reload(); } }} />
          : <OrderDetail order={o} />}
        {saved && <Modal kind={saved.error ? "error" : "ok"} title={saved.error ? "No se guardaron los cambios" : "Pedido actualizado"} onClose={() => setSaved(null)}
          actions={<button className="btn" onClick={() => setSaved(null)}>{saved.error ? "Volver y corregir" : "Listo"}</button>}>
          <p>{saved.error ? errorText(saved.error) : "El total y el stock ya quedaron al día."}</p></Modal>}
      </div>
      <aside className="summary">
        <h2>Cambiar estado</h2>
        {msg && <Message kind={msg.kind}>{msg.text}</Message>}
        {editing ? <p>Guarda o cancela la edición para cambiar el estado.</p> : NEXT[o.status].length === 0 ? <p>Este pedido ya terminó.</p> : <div className="form">
          {needsShipping && <Field label="Costo de envío (COP)" hint="Se suma al total del pedido."><input inputMode="numeric" value={shipping} onChange={(e) => setShipping(e.target.value.replace(/\D/g, ""))} /></Field>}
          <Field label="Nota (opcional)" hint="El cliente la verá, por ejemplo: número de guía."><textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {NEXT[o.status].map((s, i) => <button key={s} className={`btn ${i ? "ghost" : ""}`} disabled={busy} onClick={() => move(s)}>{ACTION[s]}</button>)}
        </div>}
        <h2>Pago</h2>
        {o.paid_at ? <>
          <p>Pagado: {cop(o.total_cop)}<br /><small>Marcado el {date(o.paid_at)}</small></p>
          {ended && <p className="warn">El pedido se canceló después de pagado. Devuelve el dinero y luego quita la marca.</p>}
          <button className="btn ghost" disabled={busy} onClick={() => pay(false)}>Quitar marca de pagado</button>
        </> : PAYABLE.includes(o.status) ? <>
          <p>Por cobrar: {cop(o.total_cop)}</p>
          <button className="btn" disabled={busy} onClick={() => pay(true)}>Marcar como pagado</button>
        </> : <p>{ended ? "No hay nada por cobrar." : "Podrás marcar el pago cuando apruebes el pedido."}</p>}
        <h2>Cliente</h2>
        <p><a href={`mailto:${o.customer_email}`}>{o.customer_email}</a>{o.guest && <small> Pidió sin cuenta</small>}<br />
          <a href={waLink(phone.length === 10 ? `57${phone}` : phone, `Hola ${o.customer_name}, te escribimos de B'ONE por tu pedido #${o.number}.`)} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a></p>
        <h2>Avisos</h2>
        <ul className="notices">{notices.data?.map((n) => <li key={n.id}>{n.channel === "email" ? "Correo" : "WhatsApp"} al {n.audience === "dueno" ? "dueño" : "cliente"}: <b>{n.status}</b>{n.last_error && <small>{n.last_error}</small>}</li>)}</ul>
      </aside>
    </div>
  );
}
