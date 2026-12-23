/** Datos de quien compra sin cuenta, guardados solo en su dispositivo y solo si marca la casilla. */
const KEY = "bone-datos";
/** El documento no se guarda: el dispositivo puede ser compartido. */
const FIELDS = ["email", "first", "last", "street", "extra", "department", "city", "postal", "phone"] as const;
export type Guest = Partial<Record<(typeof FIELDS)[number], string>>;

export function readGuest(): Guest | null {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    return g && Object.fromEntries(FIELDS.flatMap((k) => (typeof g[k] === "string" ? [[k, g[k]]] : [])));
  } catch { return null; }
}

export function saveGuest(f: Record<string, string>, keep: boolean) {
  try {
    if (keep) localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, (f[k] ?? "").trim()]))));
    else localStorage.removeItem(KEY);
  } catch { /* sin almacenamiento */ }
}

/** Une los campos separados en el nombre y la dirección que recibe el pedido. */
export const joinGuest = (f: Record<string, string>) => ({
  name: `${f.first.trim()} ${f.last.trim()}`,
  address: [f.street.trim(), f.extra.trim(), f.postal.trim() && `Código postal ${f.postal.trim()}`].filter(Boolean).join(", "),
});
