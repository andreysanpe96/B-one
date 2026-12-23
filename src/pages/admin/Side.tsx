import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { BARCODE, CLOSE, GRID, Icon, LEAVE, LIST, MENU, PICTURE, SLIDERS, STAR, STORE, TAG } from "../../components/Icon";
import { Logo } from "../../components/Logo";
import { supabase } from "../../lib/supabase";
import { PANEL } from "../../lib/paths";

const GROUPS: [string, [string, string, string][]][] = [
  ["Ventas", [["pedidos", "Pedidos", LIST]]],
  ["Inventario", [["productos", "Productos", TAG], ["escanear", "Escanear", BARCODE]]],
  ["Tienda", [["portada", "Portada", PICTURE], ["marcas", "Marcas", STAR], ["categorias", "Categorías", GRID], ["ajustes", "Ajustes", SLIDERS]]],
];

/** Menú de Administrar: barra lateral en pantallas anchas; en las demás se abre con el botón Menú. */
export function Side({ pending }: { pending: number }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [pathname]);
  const badge = pending > 0 && <b className="pending">{pending}<span className="sr"> por aprobar</span></b>;
  return (
    <aside className={open ? "side open" : "side"} onKeyDown={(e) => { if (e.key === "Escape" && open) { setOpen(false); button.current?.focus(); } }}>
      <div className="sidehead">
        <Link to={`${PANEL}/pedidos`} aria-label="Administrar"><Logo /></Link>
        <button ref={button} type="button" aria-expanded={open} aria-controls="menu-admin" onClick={() => setOpen(!open)}><Icon d={open ? CLOSE : MENU} />{open ? "Cerrar" : "Menú"}{!open && badge}</button>
      </div>
      <nav id="menu-admin" aria-label="Administración">
        {GROUPS.map(([title, links]) => (
          <div key={title} role="group" aria-label={title}>
            <p aria-hidden="true">{title}</p>
            {links.map(([to, label, icon]) => <NavLink key={to} to={`${PANEL}/${to}`} onClick={() => setOpen(false)}><Icon d={icon} />{label}{to === "pedidos" && badge}</NavLink>)}
          </div>))}
        <div className="out">
          <Link to="/"><Icon d={STORE} />Ver la tienda</Link>
          <button type="button" onClick={() => supabase.auth.signOut()}><Icon d={LEAVE} />Salir</button>
        </div>
      </nav>
    </aside>
  );
}
