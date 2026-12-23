import { createClient } from "@supabase/supabase-js";

// Tolera una barra final en la variable: con ella fallarían las direcciones de las fotos.
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string).replace(/\/+$/, "");
export const supabase = createClient(SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string, {
  auth: { flowType: "pkce" },
});

export const imageUrl = (path: string) =>
  `${SUPABASE_URL}/storage/v1/object/public/catalogo/${path.split("/").map(encodeURIComponent).join("/")}`;

/** Columnas que necesita una tarjeta de producto, con sus tallas y colores. */
export const CARD = "*, variants:product_variants(id,size,color,color_hex,stock,active)";

/** Indica si un acceso externo está activado en Supabase, para no mostrar botones que fallarían. */
export async function providerEnabled(name: "google"): Promise<boolean> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string } });
  if (!res.ok) return false;
  return ((await res.json()) as { external?: Record<string, boolean> }).external?.[name] === true;
}

/** Devuelve los datos o lanza el error de Supabase. */
export async function must<T>(q: PromiseLike<{ data: T; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await q;
  if (error) throw error;
  return data as NonNullable<T>;
}

export function errorText(e: unknown): string {
  const { code, message } = (e ?? {}) as { code?: string; message?: string };
  if (code === "P0001" && message) return message;
  if (code === "23505") return "Ya existe un registro con ese nombre o combinación.";
  if (code === "23503") return "No se puede borrar porque tiene productos asociados. Desactívalo en su lugar.";
  if (code === "23514") return "Hay un valor fuera del rango permitido.";
  if (code === "42501") return "No tienes permiso para hacer esto.";
  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit")
    return "Demasiados intentos. Espera unos minutos y vuelve a probar.";
  return "No pudimos completar la acción. Revisa tu conexión e inténtalo de nuevo.";
}
