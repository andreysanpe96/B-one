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
export const DEPARTMENTS = ["Amazonas", "Antioquia", "Arauca", "Atlántico", "Bogotá D.C.", "Bolívar", "Boyacá", "Caldas", "Caquetá", "Casanare", "Cauca", "Cesar", "Chocó", "Córdoba", "Cundinamarca", "Guainía", "Guaviare", "Huila", "La Guajira", "Magdalena", "Meta", "Nariño", "Norte de Santander", "Putumayo", "Quindío", "Risaralda", "San Andrés y Providencia", "Santander", "Sucre", "Tolima", "Valle del Cauca", "Vaupés", "Vichada"];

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
