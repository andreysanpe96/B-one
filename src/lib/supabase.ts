import { createClient } from "@supabase/supabase-js";

// Tolera una barra final en la variable: con ella fallarían las direcciones de las fotos.
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string).replace(/\/+$/, "");
export const supabase = createClient(SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string, {
  auth: { flowType: "pkce" },
});

export const imageUrl = (path: string) =>
  `${SUPABASE_URL}/storage/v1/object/public/catalogo/${path.split("/").map(encodeURIComponent).join("/")}`;

/** Columnas que necesita una tarjeta de producto, con sus tallas, colores y fotos. */
export const CARD = "*, variants:product_variants(id,size,color,color_hex,stock,active), images:product_images(path,position,color)";

/** Accesos externos que la tienda sabe usar. Cada botón aparece al activar el suyo en Supabase. */
export const PROVIDERS = { google: "Google", facebook: "Facebook" } as const;
export type Provider = keyof typeof PROVIDERS;

export async function enabledProviders(): Promise<Provider[]> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string } });
  if (!res.ok) return [];
  const { external = {} } = (await res.json()) as { external?: Record<string, boolean> };
  return (Object.keys(PROVIDERS) as Provider[]).filter((p) => external[p] === true);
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
