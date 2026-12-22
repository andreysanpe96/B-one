import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Failed, Field, Loading, Message, Totals } from "../components/ui";
import { useCartLines } from "../lib/cartLines";
import { useStore } from "../lib/store";
import { errorText, must, supabase } from "../lib/supabase";
import { cop, LEGAL_VERSION, useAsync, useTitle } from "../lib/util";

const DEPARTMENTS = ["Amazonas", "Antioquia", "Arauca", "Atlántico", "Bogotá D.C.", "Bolívar", "Boyacá", "Caldas", "Caquetá", "Casanare", "Cauca", "Cesar", "Chocó", "Córdoba", "Cundinamarca", "Guainía", "Guaviare", "Huila", "La Guajira", "Magdalena", "Meta", "Nariño", "Norte de Santander", "Putumayo", "Quindío", "Risaralda", "San Andrés y Providencia", "Santander", "Sucre", "Tolima", "Valle del Cauca", "Vaupés", "Vichada"];

export function Checkout() {
  useTitle("Confirmar pedido");
  const { session, ready, cart, clearCart } = useStore();
  const c = useCartLines();
  const go = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const uid = session?.user.id;
  const profile = useAsync(async () => uid ? must(supabase.from("profiles").select("full_name,phone").eq("id", uid).single()) : null, [uid]);

  if (!ready) return <Loading />;
  if (!session) return <Navigate to="/ingresar?volver=/checkout" replace />;
  if (cart.items.length === 0 && busy) return <Loading />; // pedido creado, redirigiendo
  if (cart.items.length === 0) return <Navigate to="/carrito" replace />;
  if (c.error) return <Failed error={c.error} retry={c.reload} />;
  if (!c.ready || profile.loading) return <Loading />;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try {
      // Se envían ids y cantidades. El total solo sirve para que el servidor avise si cambió algún precio.
      const id = await must(supabase.rpc("create_order", {
        p_key: cart.key,
        p_items: cart.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
        p_shipping: { name: f.name, phone: f.phone, department: f.department, city: f.city, address: f.address, notes: f.notes },
        p_terms_version: LEGAL_VERSION,
        p_expected_total: c.total,
      }));
      go(`/pedido/${id}?nuevo=1`, { replace: true });
      clearCart();
    } catch (err) {
      setError(errorText(err)); setBusy(false); c.reload();
    }
  };
  return (
    <form className="page split" onSubmit={submit}>
      <div className="form">
        <h1>Confirmar pedido</h1>
        <Message>{error}</Message>
        <fieldset className="form pair"><legend>Quién recibe</legend>
        <Field label="Nombre completo"><input name="name" required minLength={3} maxLength={120} autoComplete="name" defaultValue={profile.data?.full_name} /></Field>
        <Field label="Celular"><input name="phone" type="tel" required pattern="\+?[0-9 ]{7,20}" title="Solo números y espacios" autoComplete="tel" defaultValue={profile.data?.phone} /></Field>
        </fieldset>
        <fieldset className="form pair"><legend>Dónde lo entregamos</legend>
        <Field label="Departamento"><select name="department" required defaultValue=""><option value="" disabled>Elige</option>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</select></Field>
        <Field label="Ciudad o municipio"><input name="city" required minLength={2} maxLength={80} autoComplete="address-level2" /></Field>
        <Field label="Dirección" hint="Incluye barrio, torre o apartamento."><input name="address" required minLength={5} maxLength={200} autoComplete="street-address" /></Field>
        <Field label="Notas (opcional)"><textarea name="notes" maxLength={500} rows={2} /></Field>
        </fieldset>
      </div>
      <aside className="summary">
        <h2>Tu pedido</h2>
        <ul className="mini">{c.lines.map((l) => <li key={l.variantId}><span>{l.quantity} × {l.product?.name ?? "Producto no disponible"}<small>{l.v?.size} · {l.v?.color}{l.wholesale && l.missing === 0 && " · Por mayor"}</small></span><b>{l.product && cop(l.unit * l.quantity)}</b></li>)}</ul>
        <Totals subtotal={c.subtotal} discount={c.discount} shipping={c.shipping} total={c.total} />
        <p>Todavía no pagas nada. Revisamos tu pedido y te escribimos para acordar el pago y la entrega.</p>
        <label className="check"><input type="checkbox" required /><span>Acepto los <Link to="/terminos" target="_blank">términos</Link> y el tratamiento de mis datos según la <Link to="/privacidad" target="_blank">política de privacidad</Link>.</span></label>
        <button className="btn big" disabled={busy || !c.valid}>{busy ? "Enviando…" : "Hacer pedido"}</button>
        {!c.valid && <p className="warn">Un producto cambió. <Link to="/carrito">Revisa tu carrito</Link>.</p>}
      </aside>
    </form>
  );
}
