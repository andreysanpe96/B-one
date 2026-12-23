import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/store";
import { errorText, supabase } from "../lib/supabase";
import { LEGAL_VERSION } from "../lib/util";
import { Message } from "./ui";

/** Pide la autorización a quien entró sin pasar por el registro (Google) o cuando cambian los documentos. */
export function ConsentGate() {
  const { consentGiven } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    const { error } = await supabase.rpc("accept_legal", { p_version: LEGAL_VERSION });
    setBusy(false);
    if (error) setError(errorText(error)); else consentGiven();
  };
  return (
    <div className="page auth">
      <h1>Antes de continuar</h1>
      <Message>{error}</Message>
      <form className="form" onSubmit={submit}>
        <label className="check"><input type="checkbox" required /><span>Acepto los <Link to="/terminos" target="_blank">términos</Link> y autorizo el tratamiento de mis datos según la <Link to="/privacidad" target="_blank">política de privacidad</Link>.</span></label>
        <button className="btn big" disabled={busy}>Continuar</button>
      </form>
      <button className="link" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
    </div>
  );
}
