import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { DocFields } from "../components/DocFields";
import { Mark } from "../components/Logo";
import { Field, Loading, Message } from "../components/ui";
import { useStore } from "../lib/store";
import { enabledProviders, errorText, PROVIDERS, supabase, type Provider } from "../lib/supabase";
import { cleanDoc, LEGAL_VERSION, safePath, useAsync, useTitle } from "../lib/util";

type Msg = { kind: "ok" | "error"; text: string } | null;
const MIN = 10;

function AuthForm({ title, submit, button, children, footer, msg, before }: {
  title: string; button: string; children: ReactNode; footer?: ReactNode; before?: ReactNode; msg: Msg; submit: (f: Record<string, string>) => Promise<void>;
}) {
  useTitle(title);
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    try { await submit(f); } finally { setBusy(false); }
  };
  return (
    <div className="access">
    <div className="stripes" aria-hidden="true"><Mark /></div>
    <div className="page auth">
      <h1>{title}</h1>
      {msg && <Message kind={msg.kind}>{msg.text}</Message>}
      {before}
      <form className="form" onSubmit={onSubmit}>{children}<button className="btn big" disabled={busy}>{busy ? "Un momento…" : button}</button></form>
      {footer}
    </div>
    </div>
  );
}
/** Botones de los accesos activados en Supabase. Vuelven a /ingresar, que lleva a la página de origen. */
function External({ back, onError }: { back: string; onError: (text: string) => void }) {
  const { data: providers } = useAsync(enabledProviders, []);
  const [busy, setBusy] = useState(false);
  if (!providers?.length) return null;
  const go = async (provider: Provider) => {
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/ingresar?volver=${encodeURIComponent(back)}`, queryParams: provider === "google" ? { prompt: "select_account" } : undefined },
    });
    if (error) { onError(errorText(error)); setBusy(false); }
  };
  return <>
    {providers.map((p) => <button key={p} type="button" className="btn big ghost" disabled={busy} onClick={() => go(p)}>Continuar con {PROVIDERS[p]}</button>)}
    <p className="or"><span>o con tu correo</span></p>
  </>;
}
const Email = () => <Field label="Correo"><input name="email" type="email" required maxLength={200} autoComplete="email" /></Field>;
const NewPassword = () => <Field label="Contraseña" hint={`Mínimo ${MIN} caracteres.`}><input name="password" type="password" required minLength={MIN} maxLength={72} autoComplete="new-password" /></Field>;

export function Login() {
  const [params] = useSearchParams();
  const back = safePath(params.get("volver"));
  const { session, ready } = useStore();
  const [msg, setMsg] = useState<Msg>(params.get("error") ? { kind: "error", text: "No se completó el ingreso. Inténtalo de nuevo." } : null);
  if (!ready) return <Loading />;
  if (session) return <Navigate to={back === "/" ? "/cuenta" : back} replace />;
  return (
    <AuthForm title="Ingresar" button="Ingresar" msg={msg}
      before={<External back={back} onError={(text) => setMsg({ kind: "error", text })} />}
      submit={async (f) => {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password });
        if (error) setMsg({ kind: "error", text: error.status === 429 ? "Demasiados intentos. Espera unos minutos." : error.code === "email_not_confirmed" ? "Confirma tu correo con el enlace que te enviamos." : "Correo o contraseña incorrectos." });
      }}
      footer={<p><Link to="/recuperar">Olvidé mi contraseña</Link><br />¿Primera vez? <Link to={`/registro?volver=${encodeURIComponent(back)}`}>Crear cuenta</Link></p>}>
      <Email />
      <Field label="Contraseña"><input name="password" type="password" required maxLength={72} autoComplete="current-password" /></Field>
    </AuthForm>
  );
}

export function SignUp() {
  const [params] = useSearchParams();
  const back = safePath(params.get("volver"));
  const { session } = useStore();
  const [msg, setMsg] = useState<Msg>(null);
  if (session) return <Navigate to={back === "/" ? "/cuenta" : back} replace />;
  return (
    <AuthForm title="Crear cuenta" button="Crear cuenta" msg={msg}
      before={<External back={back} onError={(text) => setMsg({ kind: "error", text })} />}
      submit={async (f) => {
        const { error } = await supabase.auth.signUp({
          email: f.email.trim(), password: f.password,
          options: { emailRedirectTo: window.location.origin + back, data: { full_name: f.name.trim(), phone: f.phone.trim(), doc_type: f.doc_type, doc_number: cleanDoc(f.doc_number), consent_version: LEGAL_VERSION } },
        });
        // Mismo mensaje exista o no la cuenta, para no revelar quién está registrado.
        setMsg(error && error.code !== "user_already_exists"
          ? { kind: "error", text: error.code === "weak_password" ? "Usa una contraseña más larga y difícil de adivinar." : errorText(error) }
          : { kind: "ok", text: "Revisa tu correo y abre el enlace para activar tu cuenta. Si ya tenías una, ingresa con ella." });
      }}
      footer={<p>¿Ya tienes cuenta? <Link to={`/ingresar?volver=${encodeURIComponent(back)}`}>Ingresar</Link></p>}>
      <Field label="Nombre completo"><input name="name" required minLength={3} maxLength={120} autoComplete="name" /></Field>
      <Field label="Celular"><input name="phone" type="tel" required pattern="\+?[0-9 ]{7,20}" title="Solo números y espacios" autoComplete="tel" /></Field>
      <DocFields />
      <Email /><NewPassword />
      <label className="check"><input type="checkbox" required /><span>Acepto los <Link to="/terminos" target="_blank">términos</Link> y autorizo el tratamiento de mis datos según la <Link to="/privacidad" target="_blank">política de privacidad</Link>.</span></label>
    </AuthForm>
  );
}

export function Forgot() {
  const [msg, setMsg] = useState<Msg>(null);
  return (
    <AuthForm title="Recuperar contraseña" button="Enviar enlace" msg={msg}
      submit={async (f) => {
        const { error } = await supabase.auth.resetPasswordForEmail(f.email.trim(), { redirectTo: `${window.location.origin}/restablecer` });
        setMsg(error?.status === 429 ? { kind: "error", text: "Demasiados intentos. Espera unos minutos." } : { kind: "ok", text: "Si el correo está registrado, recibirás un enlace para crear una contraseña nueva." });
      }}><Email /></AuthForm>
  );
}

export function Reset() {
  const { session, ready } = useStore();
  const [msg, setMsg] = useState<Msg>(null);
  const go = useNavigate();
  if (!ready) return <Loading />;
  if (!session) return <div className="page auth"><h1>El enlace venció</h1><p><Link to="/recuperar">Pide uno nuevo</Link> y ábrelo en este mismo navegador.</p></div>;
  return (
    <AuthForm title="Nueva contraseña" button="Guardar contraseña" msg={msg}
      submit={async (f) => {
        const { error } = await supabase.auth.updateUser({ password: f.password });
        if (error) return setMsg({ kind: "error", text: error.code === "insufficient_aal" ? "Primero completa la verificación en dos pasos en el panel." : error.code === "same_password" ? "Usa una contraseña distinta a la anterior." : error.code === "weak_password" ? "Usa una contraseña más larga y difícil de adivinar." : errorText(error) });
        await supabase.auth.signOut({ scope: "others" });
        go("/cuenta", { replace: true });
      }}><NewPassword /></AuthForm>
  );
}
