import { supabase } from "./supabase";
import type { Order } from "./types";

export async function fetchOrder(id: string): Promise<Order | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabase.from("orders")
    .select("*, items:order_items(*), events:order_events(id,status,note,created_at)")
    .eq("id", id).order("id", { referencedTable: "order_items" }).order("id", { referencedTable: "order_events" }).maybeSingle();
  if (error) throw error;
  return data as Order | null;
}

/** Pedido hecho sin cuenta: se abre con su enlace privado. */
export async function fetchGuestOrder(id: string): Promise<Order | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabase.rpc("guest_order", { p_order: id });
  if (error) throw error;
  return data as Order | null;
}
