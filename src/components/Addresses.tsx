import { useEffect, useState, type FormEvent } from "react";
import { fetchAddresses, MAX_ADDRESSES, type Address } from "../lib/addresses";
import { useStore } from "../lib/store";
import { errorText, supabase } from "../lib/supabase";
import { useAsync } from "../lib/util";
import { CHECK, Icon } from "./Icon";
import { Place } from "./Place";
import { Failed, Field, Loading, Message } from "./ui";

/** "Mis direcciones", dentro de Mis datos: agregar, editar y eliminar. */
export function Addresses() {
  const uid = useStore().session!.user.id;
  const { data, error, reload } = useAsync(fetchAddresses, [uid]);
  const [editing, setEditing] = useState<Address | "nueva" | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  useEffect(() => {
    if (msg?.kind !== "ok") return;
    const t = setTimeout(() => setMsg(null), 4000);
    return () => clearTimeout(t);
  }, [msg]);
  const [busy, setBusy] = useState(false);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading />;
  const done = (error: unknown, text: string) => {
    setBusy(false);
    setMsg(error ? { kind: "error", text: errorText(error) } : { kind: "ok", text });
    if (!error) { setEditing(null); reload(); }
  };
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const row = { label: f.label.trim(), department: f.department, city: f.city, address: f.address.trim() };
    setBusy(true);
    const { error } = editing === "nueva" ? await supabase.from("addresses").insert(row) : await supabase.from("addresses").update(row).eq("id", (editing as Address).id);
    done(error, "Dirección guardada");
  };
  const remove = async (a: Address) => {
    if (!window.confirm(`¿Eliminar la dirección ${a.label || a.address}?`)) return;
    setBusy(true);
    const { error } = await supabase.from("addresses").delete().eq("id", a.id);
    done(error, "Dirección eliminada");
  };
  const now = editing === "nueva" ? null : editing;
  return (
    <section className="myplaces" aria-labelledby="mis-direcciones">
      <div className="placeshead"><h2 id="mis-direcciones">Mis direcciones</h2><p role="status">{msg?.kind === "ok" && <><Icon d={CHECK} />{msg.text}</>}</p></div>
      {msg?.kind === "error" && <Message>{msg.text}</Message>}
      {editing ? (
        <form key={now?.id ?? "nueva"} className="form summary" onSubmit={save}>
          <h3>{now ? "Editar dirección" : "Nueva dirección"}</h3>
          <Field label="Nombre (opcional)" hint="Por ejemplo: Casa u Oficina."><input name="label" maxLength={40} defaultValue={now?.label} /></Field>
          <Place department={now?.department} city={now?.city} />
          <Field label="Dirección" hint="Incluye barrio, torre o apartamento."><input name="address" required minLength={5} maxLength={200} autoComplete="street-address" defaultValue={now?.address} /></Field>
          <div className="actions"><button className="btn" disabled={busy}>{busy ? "Guardando…" : "Guardar dirección"}</button><button type="button" className="btn ghost" disabled={busy} onClick={() => setEditing(null)}>Cancelar</button></div>
        </form>
      ) : (
        <>
          {data.length === 0 && <p>Aún no tienes direcciones guardadas. Agrega una y podrás escogerla al comprar.</p>}
          {data.length > 0 && <ul className="places">{data.map((a) => (
            <li key={a.id}><span>{a.label && <strong>{a.label}</strong>}{a.address}<small>{a.city}, {a.department}</small></span>
              <div><button type="button" className="link" aria-label={`Editar ${a.label || a.address}`} onClick={() => { setMsg(null); setEditing(a); }}>Editar</button>
                <button type="button" className="link" disabled={busy} aria-label={`Eliminar ${a.label || a.address}`} onClick={() => remove(a)}>Eliminar</button></div></li>))}</ul>}
          {data.length < MAX_ADDRESSES ? <p><button type="button" className="btn" onClick={() => { setMsg(null); setEditing("nueva"); }}>Agregar dirección</button></p>
            : <p className="muted">Llegaste al máximo de {MAX_ADDRESSES} direcciones. Elimina una para agregar otra.</p>}
        </>
      )}
    </section>
  );
}
