import { useState } from "react";
import { citiesOf, DEPARTMENTS } from "../lib/cities";
import { Field } from "./ui";

/** Departamento y municipio: la segunda lista depende de la primera. Conserva los valores de pedidos anteriores aunque no estén en la lista. */
export function Place({ department = "", city = "" }: { department?: string; city?: string }) {
  const [dep, setDep] = useState(department);
  const [town, setTown] = useState(city);
  const cities = citiesOf(dep);
  const extra = dep !== "" && dep === department && city !== "" && !cities.includes(city) ? [city] : [];
  const change = (d: string) => { const list = citiesOf(d); setDep(d); setTown(list.length === 1 ? list[0] : ""); };
  return (
    <>
      <Field label="Departamento"><select name="department" required value={dep} onChange={(e) => change(e.target.value)}>
        <option value="" disabled>Elige</option>{[...new Set([...(department ? [department] : []), ...DEPARTMENTS])].map((d) => <option key={d}>{d}</option>)}</select></Field>
      <Field label="Ciudad o municipio"><select name="city" required disabled={dep === ""} value={town} onChange={(e) => setTown(e.target.value)}>
        <option value="" disabled>Elige</option>{[...extra, ...cities].map((c) => <option key={c}>{c}</option>)}</select></Field>
    </>
  );
}
