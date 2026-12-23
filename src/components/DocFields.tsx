import { useState } from "react";
import { DOCS } from "../lib/util";
import { Field } from "./ui";

/** Tipo y número de documento. Lo que se puede escribir depende del tipo. */
export function DocFields({ type = "", number = "", required = true }: { type?: string; number?: string; required?: boolean }) {
  const [doc, setDoc] = useState(type);
  const rule = DOCS[doc];
  const must = required || doc !== "";
  return (
    <>
      <Field label="Tipo de documento"><select name="doc_type" required={required} value={doc} onChange={(e) => setDoc(e.target.value)}>
        <option value="" disabled={required}>Elige</option>{Object.entries(DOCS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</select></Field>
      <Field label="Número de documento"><input name="doc_number" required={must} disabled={!must} maxLength={16} pattern={rule?.pattern} title={rule?.hint} inputMode={doc === "PA" || doc === "NIT" ? "text" : "numeric"} autoComplete="off" placeholder=" " defaultValue={number} /></Field>
    </>
  );
}
