import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { Failed, Field, Loading, Message, PaidPill, StatusPill } from "../components/ui";
import { useStore } from "../lib/store";
import { errorText, must, supabase } from "../lib/supabase";
import type { Order } from "../lib/types";
import { cop, date, useAsync, useTitle } from "../lib/util";

export function Account() {
  useTitle("Mi cuenta");
  const { session, ready } = useStore();
  const uid = session?.user.id;
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const { data, error, reload } = useAsync(async () => {
    if (!uid) return null;
    const [profile, orders] = await Promise.all([
      must(supabase.from("profiles").select("full_name,phone").eq("id", uid).single()),
      must(supabase.from("orders").select("id,number,status,total_cop,created_at,paid_at").eq("user_id", uid).order("created_at", { ascending: false }).limit(100)),
    ]);
    return { profile, orders: orders as Pick<Order, "id" | "number" | "status" | "total_cop" | "created_at" | "paid_at">[] };
  }, [uid]);
  if (!ready) return <Loading />;
  if (!session) return <Navigate to="/ingresar?volver=/cuenta" replace />;
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading />;

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const { error } = await supabase.from("profiles").update({ full_name: String(f.get("name")).trim(), phone: String(f.get("phone")).trim() }).eq("id", uid!);
    setMsg(error ? { kind: "error", text: errorText(error) } : { kind: "ok", text: "Datos guardados." });
  };
  return (
    <div className="page split">
      <div>
        <h1>Mis pedidos</h1>
        {data.orders.length === 0 ? <p>Aún no has hecho pedidos. <Link to="/catalogo">Ver el catálogo</Link></p> :
          <ul className="rows">{data.orders.map((o) => (
            <li key={o.id}><Link to={`/pedido/${o.id}`}><b>#{o.number}</b><span>{date(o.created_at)}</span><StatusPill s={o.status} /><PaidPill o={o} /><b>{cop(o.total_cop)}</b></Link></li>))}</ul>}
      </div>
      <aside className="summary">
        <h2>Mis datos</h2>
        <p>{session.user.email}</p>
        <form className="form" onSubmit={save}>
          {msg && <Message kind={msg.kind}>{msg.text}</Message>}
          <Field label="Nombre"><input name="name" maxLength={120} autoComplete="name" defaultValue={data.profile.full_name} /></Field>
          <Field label="Celular"><input name="phone" type="tel" pattern="[0-9+ ]{0,20}" autoComplete="tel" defaultValue={data.profile.phone} /></Field>
          <button className="btn">Guardar</button>
        </form>
        <button className="link" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
      </aside>
    </div>
  );
}
