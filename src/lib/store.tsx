import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { readHome, type HomeStyle } from "./home";
import { must, supabase } from "./supabase";
import type { Settings } from "./types";
import { LEGAL_VERSION } from "./util";

type CartItem = { variantId: string; quantity: number };
/** `key` identifica el intento de compra: si se reintenta, el servidor devuelve el mismo pedido. */
type Cart = { key: string; items: CartItem[] };
/** Último producto agregado, para confirmarlo en pantalla. */
type Notice = { at: number; name: string; detail: string; path: string | null | undefined; quantity: number; price: number };
type Store = {
  session: Session | null; ready: boolean; hasAdminRole: boolean; needsConsent: boolean; consentGiven: () => void; settings: Settings | null;
  /** Fondos de la portada. */
  home: HomeStyle; setHome: (h: HomeStyle) => void;
  cart: Cart; count: number;
  setQuantity: (variantId: string, quantity: number) => void;
  add: (variantId: string, quantity: number) => void;
  clearCart: () => void;
  notice: Notice | null; announce: (n: Omit<Notice, "at"> | null) => void;
};

const Ctx = createContext<Store | null>(null);
const KEY = "bone-carrito";
const HOME_KEY = "bone-portada";
/** Últimos fondos vistos: evita que se vean los originales mientras cargan los guardados. */
const cachedHome = () => { try { return readHome(JSON.parse(localStorage.getItem(HOME_KEY) ?? "null")); } catch { return readHome(null); } };
const empty = (): Cart => ({ key: crypto.randomUUID(), items: [] });

function readCart(): Cart {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "") as Cart;
    if (typeof c.key === "string" && Array.isArray(c.items))
      return { key: c.key, items: c.items.filter((i) => typeof i.variantId === "string" && i.quantity >= 1 && i.quantity <= 500) };
  } catch { /* carrito ausente o dañado */ }
  return empty();
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [role, setRole] = useState<{ uid: string; admin: boolean; consent: boolean } | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [home, setHome] = useState(cachedHome);
  const [cart, setCart] = useState<Cart>(readCart);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    must(supabase.from("store_settings").select("*").single()).then((s) => { setSettings(s as Settings); setHome(readHome((s as Settings).home)); }, () => {});
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); setSessionReady(true); });
    return () => data.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) return;
    let live = true;
    // Solo decide qué mostrar: los permisos reales los aplica la base de datos.
    Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", uid).maybeSingle(),
      supabase.from("consents").select("id").eq("user_id", uid).eq("version", LEGAL_VERSION).limit(1),
    ]).then(([r, c]) => live && setRole({ uid, admin: r.data?.role === "admin", consent: !!c.error || c.data.length > 0 }));
    return () => { live = false; };
  }, [uid]);

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch { /* sin almacenamiento */ } }, [cart]);

  useEffect(() => { try { localStorage.setItem(HOME_KEY, JSON.stringify(home)); } catch { /* sin almacenamiento */ } }, [home]);

  const value = useMemo<Store>(() => {
    const change = (id: string, f: (q: number) => number) => setCart((c) => {
      const q = Math.min(500, f(c.items.find((i) => i.variantId === id)?.quantity ?? 0));
      const rest = c.items.some((i) => i.variantId === id)
        ? c.items.map((i) => (i.variantId === id ? { ...i, quantity: q } : i))
        : [...c.items, { variantId: id, quantity: q }];
      return { key: crypto.randomUUID(), items: rest.filter((i) => i.quantity > 0) };
    });
    return {
      session, settings, cart, home, setHome, notice,
      announce: (n) => setNotice(n && { ...n, at: Date.now() }),
      ready: sessionReady && (!uid || role?.uid === uid),
      hasAdminRole: !!uid && role?.uid === uid && role.admin,
      needsConsent: !!uid && role?.uid === uid && !role.consent,
      consentGiven: () => setRole((r) => r && { ...r, consent: true }),
      count: cart.items.reduce((n, i) => n + i.quantity, 0),
      setQuantity: (id, q) => change(id, () => q),
      add: (id, q) => change(id, (old) => old + q),
      clearCart: () => setCart(empty()),
    };
  }, [session, sessionReady, role, settings, cart, uid, home, notice]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore fuera de StoreProvider");
  return s;
}
