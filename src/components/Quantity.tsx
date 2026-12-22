import { useEffect, useState } from "react";

/** Cantidad con botones y campo para escribirla (útil al por mayor). Nunca sale del rango 1 a max. */
export function Quantity({ value, max, label, onChange, onRemove }: { value: number; max: number; label: string; onChange: (n: number) => void; onRemove?: () => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const type = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 3);
    const n = Math.min(Number(digits), Math.max(1, max));
    setText(digits && n ? String(n) : digits);
    if (n >= 1) onChange(n);
  };
  return (
    <span className="qty" role="group" aria-label={label}>
      <button type="button" aria-label="Quitar una unidad" disabled={value <= 1 && !onRemove} onClick={() => (value <= 1 ? onRemove?.() : onChange(value - 1))}>−</button>
      <input inputMode="numeric" aria-label={label} value={text} onChange={(e) => type(e.target.value)} onBlur={() => setText(String(value))} onFocus={(e) => e.target.select()} />
      <button type="button" aria-label="Agregar una unidad" disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
      {onRemove && <button type="button" className="link" onClick={onRemove}>Eliminar</button>}
    </span>
  );
}
