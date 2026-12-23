import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useStore } from "../lib/store";
import { supabase } from "../lib/supabase";
import { Icon, LEAVE, LIST, PERSON } from "./Icon";

/** Ícono de la persona: sin sesión lleva a ingresar; con sesión abre un menú corto. */
export function AccountMenu() {
  const { session } = useStore();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [pathname, session]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("focusin", outside); document.removeEventListener("keydown", key); };
  }, [open]);
  if (!session) return <NavLink to="/ingresar" className="icon" aria-label="Ingresar" title="Ingresar"><Icon d={PERSON} /></NavLink>;
  return (
    <div className="person" ref={box}>
      <button ref={button} type="button" className={pathname.startsWith("/cuenta") ? "icon active" : "icon"} aria-label="Tu cuenta" title="Tu cuenta" aria-expanded={open} onClick={() => setOpen(!open)}><Icon d={PERSON} /></button>
      {open && (
        <ul>
          <li><Link to="/cuenta" onClick={() => setOpen(false)}><Icon d={LIST} />Mis pedidos</Link></li>
          <li><Link to="/cuenta/datos" onClick={() => setOpen(false)}><Icon d={PERSON} />Mis datos</Link></li>
          <li><button type="button" onClick={() => { setOpen(false); supabase.auth.signOut(); }}><Icon d={LEAVE} />Cerrar sesión</button></li>
        </ul>)}
    </div>
  );
}
