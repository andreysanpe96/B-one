import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { readGuest } from "../lib/guest";
import { DocFields } from "./DocFields";
import { Place } from "./Place";
import { Field } from "./ui";

/** Campo con un botón "?" que muestra para qué se pide. */
function Helped({ label, help, children }: { label: string; help: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="helped">
      <Field label={label}>{children}</Field>
      <button type="button" aria-label={`Para qué pedimos: ${label}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>?</button>
      <small id={id} role="status">{open && help}</small>
    </div>
  );
}

/** Datos de quien compra sin cuenta. El nombre del campo va dentro y sube al escribir (lo hace el CSS con placeholder=" "). */
export function GuestFields() {
  const [g] = useState(readGuest);
  return (
    <div className="guest">
      <fieldset aria-label="Contacto">
        <div className="guesthead"><h2>Contacto</h2><Link to="/ingresar?volver=/checkout">Iniciar sesión</Link></div>
        <Helped label="Correo electrónico" help="Ahí te avisamos del estado de tu pedido."><input name="email" type="email" required maxLength={254} autoComplete="email" placeholder=" " defaultValue={g?.email} /></Helped>
      </fieldset>
      <fieldset aria-label="Entrega">
        <div className="guesthead"><h2>Entrega</h2></div>
        <Field label="País / Región"><select autoComplete="country-name"><option>Colombia</option></select></Field>
        <div className="two">
          <Field label="Nombre"><input name="first" required minLength={2} maxLength={59} autoComplete="given-name" placeholder=" " defaultValue={g?.first} /></Field>
          <Field label="Apellidos"><input name="last" required minLength={2} maxLength={60} autoComplete="family-name" placeholder=" " defaultValue={g?.last} /></Field>
        </div>
        <div className="two"><DocFields /></div>
        <Field label="Dirección"><input name="street" required minLength={5} maxLength={120} autoComplete="address-line1" placeholder=" " defaultValue={g?.street} /></Field>
        <Field label="Casa, apartamento, etc. (opcional)"><input name="extra" maxLength={50} autoComplete="address-line2" placeholder=" " defaultValue={g?.extra} /></Field>
        <div className="three">
          <Place department={g?.department} city={g?.city} />
          <Field label="Código postal"><input name="postal" inputMode="numeric" pattern="[0-9]{6}" title="6 números" maxLength={6} autoComplete="postal-code" placeholder=" " defaultValue={g?.postal} /></Field>
        </div>
        <Helped label="Teléfono" help="Te escribimos a este número para acordar el pago y la entrega."><input name="phone" type="tel" required pattern="\+?[0-9 ]{7,20}" title="Solo números y espacios" autoComplete="tel" placeholder=" " defaultValue={g?.phone} /></Helped>
        <Field label="Notas (opcional)"><textarea name="notes" maxLength={500} rows={2} placeholder=" " /></Field>
        <label className="check"><input type="checkbox" name="keep" defaultChecked={!!g} /><span>Guardar mi información en este dispositivo para la próxima vez<small>Menos el documento, por seguridad.</small></span></label>
      </fieldset>
    </div>
  );
}
