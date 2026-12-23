import { useCallback, useEffect, useState } from "react";
import type { OrderStatus, Settings } from "./types";

export const LEGAL_VERSION = "2026-12-23";
export const SITE = "B'ONE";

export const cop = (n: number) => "$" + Math.round(n).toLocaleString("es-CO");
export const date = (s: string) =>
  new Date(s).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const slugify = (s: string) => plain(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
/** Escapa los comodines de LIKE para que la búsqueda sea literal. */
export const likeTerm = (s: string) => `%${plain(s).trim().slice(0, 60).replace(/[\\%_]/g, "\\$&")}%`;

/** Solo permite volver a rutas internas (evita redirecciones abiertas). */
export const safePath = (p: string | null) => (p && /^\/(?![/\\])/.test(p) && !/[\u0000-\u001f\\]/.test(p) ? p : "/");

/** "Talla M · Negro", sin los valores que no dicen nada. */
export const describe = (v: { size: string; color: string }) => [v.size !== "Única" && `Talla ${v.size}`, v.color !== "Único" && v.color].filter(Boolean).join(" · ");

/** Documentos aceptados. Las mismas reglas que place_order en la base de datos. */
export const DOCS: Record<string, { label: string; pattern: string; hint: string }> = {
  CC: { label: "Cédula de ciudadanía", pattern: "[0-9. ]{5,16}", hint: "Solo números" },
  CE: { label: "Cédula de extranjería", pattern: "[0-9. ]{5,16}", hint: "Solo números" },
  PPT: { label: "Permiso por Protección Temporal", pattern: "[0-9. ]{5,16}", hint: "Solo números" },
  PA: { label: "Pasaporte", pattern: "[A-Za-z0-9]{5,15}", hint: "Letras y números, sin espacios" },
  NIT: { label: "NIT", pattern: "[0-9.]{8,13}(-[0-9])?", hint: "Con el dígito de verificación, por ejemplo 900123456-7" },
};

/** Quita puntos y espacios, como lo guarda la base de datos. */
export const cleanDoc = (n = "") => n.replace(/[\s.]/g, "").toUpperCase();

/** Costo de envío: null = por confirmar. Es informativo; el servidor lo recalcula. */
export function shippingFor(total: number, s: Pick<Settings, "shipping_fee_cop" | "free_shipping_from_cop">) {
  return s.free_shipping_from_cop != null && total >= s.free_shipping_from_cop ? 0 : s.shipping_fee_cop;
}

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "XXXL", "3XL"];
export function compareSizes(a: string, b: string) {
  const [i, j] = [SIZE_ORDER.indexOf(a.toUpperCase()), SIZE_ORDER.indexOf(b.toUpperCase())];
  if (i >= 0 && j >= 0) return i - j;
  if (i >= 0 || j >= 0) return i >= 0 ? -1 : 1; // primero letras, luego números y el resto
  return a.localeCompare(b, "es", { numeric: true });
}

export const waLink = (phone: string, text: string) =>
  `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;

export const STATUS: Record<OrderStatus, string> = {
  pendiente: "Por aprobar", aprobado: "Aprobado", preparando: "En preparación", enviado: "Enviado",
  entregado: "Entregado", rechazado: "Rechazado", cancelado: "Cancelado",
};
/** Estados en los que el total ya es definitivo y se puede cobrar. */
export const PAYABLE: OrderStatus[] = ["aprobado", "preparando", "enviado", "entregado"];

export const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pendiente: ["aprobado", "rechazado"], aprobado: ["preparando", "cancelado"], preparando: ["enviado", "cancelado"],
  enviado: ["entregado", "cancelado"], entregado: [], rechazado: [], cancelado: [],
};

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, set] = useState<{ data?: T; error?: unknown; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    set((s) => ({ ...s, loading: true, error: undefined }));
    fn().then((data) => live && set({ data, loading: false }), (error) => live && set({ error, loading: false }));
    return () => { live = false; };
    // Las dependencias las define quien usa el hook.
  }, [...deps, tick]);
  return { ...state, reload: useCallback(() => setTick((t) => t + 1), []) };
}

export function useTitle(t?: string) {
  useEffect(() => { document.title = t ? `${t} · ${SITE}` : `${SITE} · Ropa, calzado y accesorios`; }, [t]);
}
