import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { buildMenu, currentTab, type MenuLink } from "../lib/menu";
import { must, supabase } from "../lib/supabase";
import type { Category } from "../lib/types";
import { useAsync } from "../lib/util";
import { Chevron } from "./Chevron";

/**
 * Pestañas de la tienda. Con cursor los desplegables se abren al pasar por encima; con el dedo o el teclado, al pulsar.
 * El panel va fuera de la fila de pestañas porque en celular esa fila se desliza de lado.
 */
export function Menu() {
  const { pathname, search } = useLocation();
  const { data: found } = useAsync(async () => {
    const [categories, brands] = await Promise.all([
      must(supabase.from("categories").select("*").eq("active", true).order("position").order("name")) as Promise<Category[]>,
      must(supabase.from("brands").select("name,slug").eq("active", true).order("position").order("name")) as Promise<{ name: string; slug: string }[]>,
    ]);
    return { categories, brands };
  }, []);
  const data = found?.categories ?? [];
  const nav = useRef<HTMLElement>(null);
  const mouse = useRef(false);
  const [open, setOpen] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const tabs = buildMenu(data, found?.brands), current = currentTab(pathname, search, data);
  const tab = tabs.find((t) => t.id === open && !t.to);

  const close = () => { setOpen(null); setGroup(null); };
  const show = (id: string, el: HTMLElement) => { if (id !== open) setGroup(null); setOpen(id); setLeft(el.getBoundingClientRect().left - nav.current!.getBoundingClientRect().left); };
  useEffect(close, [pathname, search]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!nav.current!.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); nav.current!.querySelector<HTMLElement>(`[data-tab="${open}"]`)?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key); };
  }, [open]);

  const links = (list: MenuLink[]) => list.map((l) => <li key={l.to}><Link to={l.to} onClick={close}>{l.label}</Link></li>);
  return (
    <nav ref={nav} className="menu" aria-label="Secciones"
      onPointerDown={(e) => { mouse.current = e.pointerType === "mouse"; }} onKeyDown={() => { mouse.current = false; }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") close(); }}>
      <ul className="tabs">{tabs.map((t) => (
        <li key={t.id}>{t.to
          ? <Link to={t.to} aria-current={current === t.id ? "page" : undefined} onPointerEnter={(e) => { if (e.pointerType === "mouse") close(); }}>
              {t.id === "sale" ? <><span aria-hidden="true">🔥</span> {t.label} <span aria-hidden="true">🔥</span></> : t.label}</Link>
          : <button type="button" data-tab={t.id} aria-expanded={open === t.id} aria-current={current === t.id ? "true" : undefined}
              onPointerEnter={(e) => { if (e.pointerType === "mouse") show(t.id, e.currentTarget); }}
              onClick={(e) => { if (open === t.id && !mouse.current) close(); else show(t.id, e.currentTarget); }}>{t.label}</button>}</li>))}</ul>
      {tab && (
        <div className="drop" style={{ left }}>
          <ul>
            {tab.groups.map((g) => (
              <li key={g.label} className="branch">
                <button type="button" aria-expanded={group === g.label} onPointerEnter={(e) => { if (e.pointerType === "mouse") setGroup(g.label); }}
                  onClick={() => setGroup(group === g.label && !mouse.current ? null : g.label)}>{g.label}<Chevron /></button>
                {group === g.label && <ul className="fly">{links(g.links)}</ul>}
              </li>))}
            {links(tab.links)}
          </ul>
        </div>)}
    </nav>
  );
}
