import { useState, type FormEvent, type ReactNode } from "react";
import { Failed, Field, Loading, Message } from "../../components/ui";
import { errorText, supabase } from "../../lib/supabase";
import { useAsync } from "../../lib/util";

export function MfaGate({ children }: { children: ReactNode }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const { data, error: failed, reload } = useAsync(async () => {
    const [aal, factors] = await Promise.all([supabase.auth.mfa.getAuthenticatorAssuranceLevel(), supabase.auth.mfa.listFactors()]);
    if (aal.error) throw aal.error;
    if (factors.error) throw factors.error;
    return { ok: aal.data.currentLevel === "aal2", factor: factors.data.totp[0], stale: factors.data.all.filter((f) => f.status === "unverified") };
  }, []);
  if (failed) return <Failed error={failed} retry={reload} />;
  if (!data) return <Loading />;
  if (data.ok) return <>{children}</>;

  const enroll = async () => {
    setBusy(true); setError("");
    for (const f of data.stale) await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data: d, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `BONE ${Date.now()}` });
    if (error) setError(errorText(error)); else setSetup({ id: d.id, qr: d.totp.qr_code, secret: d.totp.secret });
    setBusy(false);
  };
  const verify = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code")).replace(/\s/g, "");
    setBusy(true); setError("");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: setup?.id ?? data.factor!.id, code });
    setBusy(false);
    if (error) setError("El código no es correcto o ya venció. Prueba con el siguiente."); else reload();
  };
  return (
    <main className="page auth">
      <h1>Verificación en dos pasos</h1>
      <Message>{error}</Message>
      {!data.factor && !setup ? <>
        <p>El panel exige un segundo factor. Necesitas una app como Google Authenticator, Microsoft Authenticator o 1Password.</p>
        <button className="btn big" disabled={busy} onClick={enroll}>Configurar</button></> : (
        <form className="form" onSubmit={verify}>
          {setup && <><p>Escanea este código con tu app. Si no puedes, escribe la clave manualmente.</p>
            <img className="qr" src={setup.qr} alt="Código QR para la app de autenticación" /><code className="secret">{setup.secret}</code></>}
          <Field label="Código de 6 dígitos"><input name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9 ]{6,7}" autoFocus /></Field>
          <button className="btn big" disabled={busy}>Verificar</button>
        </form>)}
    </main>
  );
}
