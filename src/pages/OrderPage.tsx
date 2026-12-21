import { useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Failed, Loading, Message, OrderDetail, PaidPill, StatusPill } from "../components/ui";
import { fetchOrder } from "../lib/orders";
import { useStore } from "../lib/store";
import { errorText, supabase } from "../lib/supabase";
import { cop, useAsync, useTitle, waLink } from "../lib/util";
import { NotFound } from "./NotFound";

export function OrderPage() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const { session, ready, settings } = useStore();
  const { data: o, error, loading, reload } = useAsync(() => session ? fetchOrder(id) : Promise.resolve(null), [id, session?.user.id]);
  const [msg, setMsg] = useState("");
  useTitle(o ? `Pedido #${o.number}` : "Pedido");
  if (!ready) return <Loading />;
  if (!session) return <Navigate to={`/ingresar?volver=/pedido/${encodeURIComponent(id)}`} replace />;
  if (error) return <Failed error={error} retry={reload} />;
  if (loading && !o) return <Loading />;
  if (!o) return <NotFound />;

  const text = `Hola, soy ${o.customer_name}. Hice el pedido #${o.number} en B'ONE:\n${o.items.map((i) => `• ${i.quantity} × ${i.product_name} (${i.size}, ${i.color})`).join("\n")}\nTotal: ${cop(o.total_cop)}${o.shipping_cop === null ? " + envío por confirmar" : ""}`;
  const cancel = async () => {
    if (!window.confirm(`¿Cancelar el pedido #${o.number}?`)) return;
    const { error } = await supabase.rpc("cancel_my_order", { p_order: o.id });
    setMsg(error ? errorText(error) : ""); reload();
  };
  return (
    <div className="page narrow">
      {params.get("nuevo") && o.status === "pendiente" && <Message kind="ok">Recibimos tu pedido. Lo revisaremos y te avisaremos cuando esté aprobado.</Message>}
      <h1>Pedido #{o.number}</h1>
      <StatusPill s={o.status} /> <PaidPill o={o} />
      <Message>{msg}</Message>
      <div className="actions">
        {settings?.whatsapp_number && <a className="btn" href={waLink(settings.whatsapp_number, text)} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>}
        {o.status === "pendiente" && <button className="btn ghost" onClick={cancel}>Cancelar pedido</button>}
      </div>
      <OrderDetail order={o} />
      <Link to="/cuenta">Ver todos mis pedidos</Link>
    </div>
  );
}
