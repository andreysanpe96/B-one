import { useState, type FormEvent } from "react";
import { Failed, Field, Loading, Message } from "../../components/ui";
import { errorText, must, supabase } from "../../lib/supabase";
import type { Settings } from "../../lib/types";
import { useAsync } from "../../lib/util";

export function AdminSettings() {
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const { data, error, reload } = useAsync(async () => {
    const [store, owner] = await Promise.all([must(supabase.from("store_settings").select("*").single()), must(supabase.from("owner_contacts").select("*").single())]);
    return { store: store as Settings, owner: owner as { notify_email: string; notify_whatsapp: string } };
  }, []);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading />;
  const { store: s, owner: o } = data;
  const missing = [!s.legal_name && "nombre legal", !s.tax_id && "NIT o documento", !s.contact_email && "correo de contacto", !o.notify_email && "correo para avisos"].filter(Boolean);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k)).trim();
    const num = (k: string) => (text(k) === "" ? null : Number(text(k)));
    const phone = (k: string) => { const d = text(k).replace(/\D/g, ""); return d.length === 10 ? `57${d}` : d; };
    try {
      await must(supabase.from("store_settings").update({
        whatsapp_number: phone("whatsapp_number"), contact_email: text("contact_email"), shipping_fee_cop: num("shipping_fee_cop"),
        free_shipping_from_cop: num("free_shipping_from_cop"), legal_name: text("legal_name"), tax_id: text("tax_id"), address: text("address"),
      }).eq("id", true).select("id").single());
      await must(supabase.from("owner_contacts").update({ notify_email: text("notify_email"), notify_whatsapp: phone("notify_whatsapp") }).eq("id", true).select("id").single());
      setMsg({ kind: "ok", text: "Ajustes guardados." }); reload();
    } catch (err) { setMsg({ kind: "error", text: errorText(err) }); }
  };
  return (
    <form className="page narrow form" onSubmit={submit}>
      <h1>Ajustes</h1>
      {missing.length > 0 && <Message kind="info">Antes de abrir la tienda completa: {missing.join(", ")}.</Message>}
      {msg && <Message kind={msg.kind}>{msg.text}</Message>}
      <h2>Avisos de pedidos</h2>
      <Field label="Correo que recibe los pedidos" hint="Privado: los clientes no lo ven."><input name="notify_email" type="email" maxLength={200} defaultValue={o.notify_email} /></Field>
      <Field label="WhatsApp que recibe los pedidos" hint="Privado. Con código de país: 57 300 123 4567"><input name="notify_whatsapp" type="tel" maxLength={20} defaultValue={o.notify_whatsapp} /></Field>
      <h2>Contacto público</h2>
      <Field label="WhatsApp de atención" hint="Los clientes podrán escribirte desde su pedido."><input name="whatsapp_number" type="tel" maxLength={20} defaultValue={s.whatsapp_number} /></Field>
      <Field label="Correo de contacto"><input name="contact_email" type="email" maxLength={200} defaultValue={s.contact_email} /></Field>
      <h2>Envíos</h2>
      <Field label="Costo de envío (COP)" hint="Vacío: lo defines al aprobar cada pedido. 0: siempre gratis."><input name="shipping_fee_cop" type="number" min={0} max={1000000} defaultValue={s.shipping_fee_cop ?? ""} /></Field>
      <Field label="Envío gratis desde (COP)" hint="Vacío: sin envío gratis por monto."><input name="free_shipping_from_cop" type="number" min={1} max={2000000000} defaultValue={s.free_shipping_from_cop ?? ""} /></Field>
      <h2>Datos legales</h2>
      <p className="muted">Aparecen en los términos y la política de privacidad.</p>
      <Field label="Nombre o razón social"><input name="legal_name" maxLength={150} defaultValue={s.legal_name} /></Field>
      <Field label="NIT o documento"><input name="tax_id" maxLength={30} defaultValue={s.tax_id} /></Field>
      <Field label="Dirección"><input name="address" maxLength={200} defaultValue={s.address} /></Field>
      <button className="btn">Guardar ajustes</button>
    </form>
  );
}
