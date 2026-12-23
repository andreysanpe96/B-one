import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { Addresses } from "../components/Addresses";
import { DocFields } from "../components/DocFields";
import { CHECK, Icon, LEAVE } from "../components/Icon";
import { Empty, Failed, Field, Loading, Message, PaidPill, StatusPill } from "../components/ui";
import { useStore } from "../lib/store";
import { errorText, must, supabase } from "../lib/supabase";
import type { Order } from "../lib/types";
import { cleanDoc, cop, date, useAsync, useTitle } from "../lib/util";

/** Marco de la cuenta: título, cerrar sesión y las dos secciones. */
export function Account() {
  const { session, ready } = useStore();
  const { pathname } = useLocation();
  if (!ready) return <Loading />;
  if (!session) return <Navigate to={`/ingresar?volver=${pathname}`} replace />;
  return (
    <div className="page">
      <header className="pagehead">
        <h1>Mi cuenta</h1>
        <button type="button" className="link leave" onClick={() => supabase.auth.signOut()}><Icon d={LEAVE} />Cerrar sesión</button>
      </header>
      <nav className="subnav" aria-label="Mi cuenta">
        <NavLink to="/cuenta" end>Mis pedidos</NavLink>
        <NavLink to="/cuenta/datos">Mis datos</NavLink>
      </nav>
      <Outlet />
    </div>
  );
}

export function MyOrders() {
  useTitle("Mis pedidos");
  const uid = useStore().session!.user.id;
  const { data, error, reload } = useAsync(async () => (await must(supabase.from("orders").select("id,number,status,total_cop,created_at,paid_at").eq("user_id", uid).order("created_at", { ascending: false }).limit(100))) as Pick<Order, "id" | "number" | "status" | "total_cop" | "created_at" | "paid_at">[], [uid]);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading />;
  return (
    <section aria-label="Mis pedidos">
      {data.length === 0 ? <Empty title="Aún no has hecho pedidos"><Link className="btn" to="/catalogo">Ver el catálogo</Link></Empty> :
        <ul className="rows">{data.map((o) => (
          <li key={o.id}><Link to={`/pedido/${o.id}`}><b>#{o.number}</b><span>{date(o.created_at)}</span><StatusPill s={o.status} /><PaidPill o={o} /><b>{cop(o.total_cop)}</b></Link></li>))}</ul>}
    </section>
  );
}

export function MyData() {
  useTitle("Mis datos");
  const { user } = useStore().session!;
  const [state, setState] = useState<"" | "busy" | "done">("");
  const [failed, setFailed] = useState("");
  // La confirmación se ve en el mismo botón y se quita sola, o al cambiar un dato.
  useEffect(() => {
    if (state !== "done") return;
    const t = setTimeout(() => setState(""), 3000);
    return () => clearTimeout(t);
  }, [state]);
  const { data, error, reload } = useAsync(async () => must(supabase.from("profiles").select("full_name,phone,doc_type,doc_number").eq("id", user.id).single()), [user.id]);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading />;
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (state === "busy") return;
    const f = new FormData(e.currentTarget);
    setState("busy"); setFailed("");
    const { error } = await supabase.from("profiles").update({ full_name: String(f.get("name")).trim(), phone: String(f.get("phone")).trim(), doc_type: String(f.get("doc_type") ?? ""), doc_number: cleanDoc(String(f.get("doc_number") ?? "")) }).eq("id", user.id);
    setFailed(error ? errorText(error) : ""); setState(error ? "" : "done");
  };
  return (
    <div className="mydata">
    <section className="summary" aria-labelledby="datos-personales">
      <h2 id="datos-personales">Datos personales</h2>
      <p><small>Correo de tu cuenta</small><br />{user.email}</p>
      <form className="form" onSubmit={save} onChange={() => setState((s) => (s === "done" ? "" : s))}>
        <Field label="Nombre"><input name="name" maxLength={120} autoComplete="name" defaultValue={data.full_name} /></Field>
        <Field label="Celular"><input name="phone" type="tel" pattern="[0-9+ ]{0,20}" autoComplete="tel" defaultValue={data.phone} /></Field>
        <DocFields type={data.doc_type} number={data.doc_number} required={false} />
        <Message>{failed}</Message>
        <button className={state === "done" ? "btn done" : "btn"} aria-disabled={state === "busy"}>{state === "done" ? <><Icon d={CHECK} />Datos guardados</> : state === "busy" ? "Guardando…" : "Guardar"}</button>
        <span className="sr" role="status">{state === "done" && "Datos guardados"}</span>
      </form>
    </section>
    <Addresses />
    </div>
  );
}
