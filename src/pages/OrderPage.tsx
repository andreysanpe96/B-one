import { useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Failed, Loading, Message, OrderDetail, PaidPill, StatusPill } from "../components/ui";
import { fetchGuestOrder, fetchOrder } from "../lib/orders";
import { useStore } from "../lib/store";
import type { OrderStatus } from "../lib/types";
import { errorText, supabase } from "../lib/supabase";
import { describe, cop, STATUS, useAsync, useTitle, waLink } from "../lib/util";
import { NotFound } from "./NotFound";

const STEPS: OrderStatus[] = ["pendiente", "aprobado", "preparando", "enviado", "entregado"];

/** Avance del pedido. No aplica a pedidos rechazados o cancelados. */
function Track({ status }: { status: OrderStatus }) {
  const at = STEPS.indexOf(status);
  return at < 0 ? null : (
    <ol className="track" aria-label="Avance del pedido">{STEPS.map((s, i) => (
      <li key={s} className={i <= at ? "done" : undefined} aria-current={i === at ? "step" : undefined}>{STATUS[s]}</li>))}</ol>
  );
}

export function OrderPage() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const { session, ready, settings } = useStore();
  const { data: o, error, loading, reload } = useAsync(async () => (session ? await fetchOrder(id) : null) ?? await fetchGuestOrder(id), [id, session?.user.id]);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState(false);
  useTitle(o ? `Pedido #${o.number}` : "Pedido");
  if (!ready) return <Loading />;
  if (error) return <Failed error={error} retry={reload} />;
  if (loading && !o) return <Loading />;
  if (!o && !session) return <Navigate to={`/ingresar?volver=/pedido/${encodeURIComponent(id)}`} replace />;
  if (!o) return <NotFound />;

  const text = `Hola, soy ${o.customer_name}. Hice el pedido #${o.number} en B'ONE:\n${o.items.map((i) => `• ${i.quantity} × ${i.product_name}${describe(i) && ` (${describe(i)})`}`).join("\n")}\nTotal: ${cop(o.total_cop)}${o.shipping_cop === null ? " + envío por confirmar" : ""}`;
  const cancel = async () => {
    if (!window.confirm(`¿Cancelar el pedido #${o.number}?`)) return;
    const { error } = await supabase.rpc(o.guest ? "cancel_guest_order" : "cancel_my_order", { p_order: o.id });
    setMsg(error ? errorText(error) : ""); reload();
  };
  return (
    <div className="page narrow">
      {params.get("nuevo") && o.status === "pendiente" && <Message kind="ok">Recibimos tu pedido. Lo revisaremos y te avisaremos cuando esté aprobado.</Message>}
      <h1>Pedido #{o.number}</h1>
      <p className="pills"><StatusPill s={o.status} /> <PaidPill o={o} /></p>
      <Track status={o.status} />
      {o.guest && <div className="notice info"><p><b>Guarda este enlace:</b> es la forma de volver a ver tu pedido. Quien lo tenga puede verlo y cancelarlo, así que no lo compartas.</p>
        <button type="button" className="btn small" onClick={() => navigator.clipboard.writeText(`${window.location.origin}/pedido/${o.id}`).then(() => setCopied(true), () => setMsg("No pudimos copiar el enlace. Cópialo de la barra del navegador."))}>{copied ? "Enlace copiado" : "Copiar enlace"}</button></div>}
      <Message>{msg}</Message>
      <div className="actions">
        {settings?.whatsapp_number && <a className="btn" href={waLink(settings.whatsapp_number, text)} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>}
        {o.status === "pendiente" && <button className="btn ghost" onClick={cancel}>Cancelar pedido</button>}
      </div>
      <OrderDetail order={o} />
      {!o.guest && <Link to="/cuenta">Ver todos mis pedidos</Link>}
    </div>
  );
}
