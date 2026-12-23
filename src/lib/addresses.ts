import { must, supabase } from "./supabase";

export type Address = { id: string; label: string; department: string; city: string; address: string };
/** El mismo tope que aplica la base de datos. */
export const MAX_ADDRESSES = 10;

/** Direcciones del cliente con sesión, primero la última que usó. La base de datos solo entrega las propias. */
export const fetchAddresses = async () =>
  (await must(supabase.from("addresses").select("id,label,department,city,address").order("used_at", { ascending: false }))) as Address[];
