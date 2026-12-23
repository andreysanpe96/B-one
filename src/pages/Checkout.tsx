import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Failed, Field, Loading, Message, Picture, Totals } from "../components/ui";
import { DocFields } from "../components/DocFields";
import { GuestFields } from "../components/GuestFields";
import { Place } from "../components/Place";
import { fetchAddresses, MAX_ADDRESSES } from "../lib/addresses";
import { useCartLines } from "../lib/cartLines";
import { joinGuest, saveGuest } from "../lib/guest";
import { photosFor } from "../lib/photos";
import { useStore } from "../lib/store";
import { errorText, must, supabase } from "../lib/supabase";
import { cleanDoc, describe, cop, LEGAL_VERSION, useAsync, useTitle } from "../lib/util";

export function Checkout() {
  useTitle("Confirmar pedido");
  const { session, ready, cart, clearCart } = useStore();
  const c = useCartLines();
  const go = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [keep, setKeep] = useState(true);
  const [pick, setPick] = useState(""); // dirección elegida; "otra" abre los campos
  const uid = session?.user.id;
  const profile = useAsync(async () => uid ? must(supabase.from("profiles").select("full_name,phone,doc_type,doc_number").eq("id", uid).single()) : null, [uid]);
  // Si las direcciones no cargan, se puede escribir una: no impiden comprar.
  const saved = useAsync(async () => uid ? fetchAddresses().catch(() => []) : [], [uid]);

  if (!ready) return <Loading />;
  // Con o sin cuenta. Sin cuenta se pide el correo y el servidor aplica límites más estrictos.
  if (cart.items.length === 0 && busy) return <Loading />; // pedido creado, redirigiendo
  if (cart.items.length === 0) return <Navigate to="/carrito" replace />;
  if (c.error) return <Failed error={c.error} retry={c.reload} />;
  if (!c.ready || profile.loading || saved.loading) return <Loading />;

  const places = saved.data ?? [];
  const place = pick === "otra" ? undefined : places.find((a) => a.id === pick) ?? places[0];

  // Deja los datos listos para la próxima compra. Si algo falla, el pedido ya está hecho y no se avisa.
  const remember = async (f: Record<string, string>) => {
    if (!uid) return saveGuest(f, !!f.keep);
    const p = profile.data, missing: Record<string, string> = {};
    if (p && !p.full_name) missing.full_name = f.name.trim();
    if (p && !p.phone) missing.phone = f.phone.trim();
    if (p && !p.doc_number) Object.assign(missing, { doc_type: f.doc_type, doc_number: cleanDoc(f.doc_number) });
    await Promise.allSettled([
      Object.keys(missing).length > 0 && supabase.from("profiles").update(missing).eq("id", uid),
      place ? supabase.from("addresses").update({ used_at: new Date().toISOString() }).eq("id", place.id)
        : f.remember && supabase.from("addresses").insert({ label: (f.label ?? "").trim(), department: f.department, city: f.city, address: f.address.trim() }),
    ]);
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (!session) Object.assign(f, joinGuest(f));
    try {
      // Se envían ids y cantidades. El total solo sirve para que el servidor avise si cambió algún precio.
      const id = await must(supabase.rpc(session ? "create_order" : "create_guest_order", {
        p_key: cart.key,
        p_items: cart.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
        p_shipping: { name: f.name, doc_type: f.doc_type, doc_number: f.doc_number, phone: f.phone, department: (place ?? f).department, city: (place ?? f).city, address: (place ?? f).address, notes: f.notes, ...(session ? {} : { email: f.email }) },
        p_terms_version: LEGAL_VERSION,
        p_expected_total: c.total,
      }));
      await remember(f);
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
        {!session ? <GuestFields /> : <>
        <fieldset className="form pair who"><legend>Quién recibe</legend>
        <Field label="Correo" hint="Es el de tu cuenta. Ahí te avisamos del pedido."><input type="email" readOnly value={session.user.email ?? ""} /></Field>
        <Field label="Nombre completo"><input name="name" required minLength={3} maxLength={120} autoComplete="name" defaultValue={profile.data?.full_name} /></Field>
        <Field label="Celular"><input name="phone" type="tel" required pattern="\+?[0-9 ]{7,20}" title="Solo números y espacios" autoComplete="tel" defaultValue={profile.data?.phone} /></Field>
        <DocFields type={profile.data?.doc_type} number={profile.data?.doc_number} />
        </fieldset>
        <fieldset className="form pair"><legend>Dónde lo entregamos</legend>
        {places.length > 0 && <div className="places" role="radiogroup" aria-label="Dirección de entrega">
          {places.map((a) => (
            <label key={a.id}><input type="radio" name="place" checked={place?.id === a.id} onChange={() => setPick(a.id)} />
              <span>{a.label && <strong>{a.label}</strong>}{a.address}<small>{a.city}, {a.department}</small></span></label>))}
          <label><input type="radio" name="place" checked={!place} onChange={() => setPick("otra")} /><span>Usar otra dirección</span></label>
        </div>}
        {!place && <>
          <Place />
          <Field label="Dirección" hint="Incluye barrio, torre o apartamento."><input name="address" required minLength={5} maxLength={200} autoComplete="street-address" /></Field>
          {places.length < MAX_ADDRESSES && <>
            <label className="check"><input type="checkbox" name="remember" checked={keep} onChange={(e) => setKeep(e.target.checked)} /><span>Guardar esta dirección en mi cuenta</span></label>
            {keep && <Field label="Nombre de la dirección (opcional)" hint="Por ejemplo: Casa u Oficina."><input name="label" maxLength={40} /></Field>}
          </>}
        </>}
        <Field label="Notas (opcional)"><textarea name="notes" maxLength={500} rows={2} /></Field>
        </fieldset>
        </>}
      </div>
      <aside className="summary">
        <h2>Tu pedido</h2>
        <ul className="mini">{c.lines.map((l) => <li key={l.variantId}><Picture path={photosFor(l.product?.images ?? [], l.v?.color)[0]?.path} alt="" /><span>{l.quantity} × {l.product?.name ?? "Producto no disponible"}<small>{[l.v && describe(l.v), l.wholesale && l.missing === 0 && "Por mayor"].filter(Boolean).join(" · ")}</small></span><b>{l.product && cop(l.unit * l.quantity)}</b></li>)}</ul>
        <Totals subtotal={c.subtotal} discount={c.discount} shipping={c.shipping} total={c.total} />
        <p>Todavía no pagas nada. Revisamos tu pedido y te escribimos para acordar el pago y la entrega.</p>
        <label className="check"><input type="checkbox" required /><span>Acepto los <Link to="/terminos" target="_blank">términos</Link> y el tratamiento de mis datos según la <Link to="/privacidad" target="_blank">política de privacidad</Link>.</span></label>
        <button className="btn big" disabled={busy || !c.valid}>{busy ? "Enviando…" : "Hacer pedido"}</button>
        {!c.valid && <p className="warn">Un producto cambió. <Link to="/carrito">Revisa tu carrito</Link>.</p>}
      </aside>
    </form>
  );
}
