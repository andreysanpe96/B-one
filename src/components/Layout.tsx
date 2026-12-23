import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AccountMenu } from "./AccountMenu";
import { Added } from "./Added";
import { ConsentGate } from "./ConsentGate";
import { BAG, Icon, SEARCH, SLIDERS } from "./Icon";
import { backdrop } from "../lib/home";
import { useStore } from "../lib/store";
import { imageUrl } from "../lib/supabase";
import { Logo } from "./Logo";
import { Menu } from "./Menu";
import { PANEL } from "../lib/paths";

export function Layout() {
  const { count, session, hasAdminRole, needsConsent, settings, home } = useStore();
  const foot = backdrop(home.foot, home.foot.image ? imageUrl(home.foot.image) : undefined);
  // El navegador muestra este color al pasarse del final de la página.
  useEffect(() => { document.documentElement.style.setProperty("--foot", home.foot.a); }, [home.foot.a]);
  const legal = ["/terminos", "/privacidad"].includes(useLocation().pathname);
  const [q, setQ] = useState("");
  const go = useNavigate();
  // El buscador se abre desde la lupa; al pulsarla de nuevo busca, o se cierra si está vacío.
  const [seeking, setSeeking] = useState(false);
  const field = useRef<HTMLInputElement>(null), lens = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (seeking) field.current!.focus(); }, [seeking]);
  const search = (e?: FormEvent) => { e?.preventDefault(); setSeeking(false); if (q.trim()) go(`/catalogo?q=${encodeURIComponent(q.trim())}`); };
  const items = count === 1 ? "1 producto" : `${count} productos`;
  return (
    <>
      <a className="skip" href="#contenido">Saltar al contenido</a>
      {hasAdminRole && <aside className="staff" aria-label="Administración"><span>Ves la tienda como administrador</span><Link to={PANEL}><Icon d={SLIDERS} />Ir a Administrar</Link></aside>}
      <header className="top">
        <Link to="/"><Logo /></Link>
        <form role="search" id="buscador" hidden={!seeking} onSubmit={search} onKeyDown={(e) => { if (e.key === "Escape") { setSeeking(false); lens.current!.focus(); } }}>
          <input ref={field} type="search" aria-label="Buscar productos" placeholder="Buscar" maxLength={60} value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <nav aria-label="Principal">
          <button ref={lens} type="button" className="icon" aria-label="Buscar" title="Buscar" aria-expanded={seeking} aria-controls="buscador" onClick={() => { if (seeking) search(); else setSeeking(true); }}><Icon d={SEARCH} /></button>
          <AccountMenu />
          <NavLink to="/carrito" className="icon cart" aria-label={`Carrito, ${items}`} title="Carrito"><Icon d={BAG} />{count > 0 && <b aria-hidden="true">{count}</b>}</NavLink>
        </nav>
        <Added />
      </header>
      <Menu />
      <main id="contenido">{needsConsent && !legal ? <ConsentGate /> : <Outlet />}</main>
      <footer {...foot} className={`foot ${foot.className}`}>
        <Logo />
        <p>Envíos a toda Colombia.{settings?.contact_email && <><br /><a href={`mailto:${settings.contact_email}`}>{settings.contact_email}</a></>}</p>
        <nav aria-label="Tienda"><Link to="/catalogo">Catálogo</Link><Link to={session ? "/cuenta" : "/ingresar"}>{session ? "Mis pedidos" : "Ingresar"}</Link></nav>
        <nav aria-label="Legal"><Link to="/terminos">Términos y cambios</Link><Link to="/privacidad">Privacidad</Link></nav>
      </footer>
    </>
  );
}
