import { useEffect, useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ConsentGate } from "./ConsentGate";
import { backdrop } from "../lib/home";
import { useStore } from "../lib/store";
import { imageUrl } from "../lib/supabase";
import { Logo } from "./Logo";
import { Menu } from "./Menu";

export function Layout() {
  const { count, session, hasAdminRole, needsConsent, settings, home } = useStore();
  const foot = backdrop(home.foot, home.foot.image ? imageUrl(home.foot.image) : undefined);
  // El navegador muestra este color al pasarse del final de la página.
  useEffect(() => { document.documentElement.style.setProperty("--foot", home.foot.a); }, [home.foot.a]);
  const legal = ["/terminos", "/privacidad"].includes(useLocation().pathname);
  const [q, setQ] = useState("");
  const go = useNavigate();
  const search = (e: FormEvent) => { e.preventDefault(); go(`/catalogo?q=${encodeURIComponent(q.trim())}`); };
  return (
    <>
      <a className="skip" href="#contenido">Saltar al contenido</a>
      <header className="top">
        <Link to="/"><Logo /></Link>
        <form role="search" onSubmit={search}>
          <input type="search" aria-label="Buscar productos" placeholder="Buscar" maxLength={60} value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <nav aria-label="Principal">
          <NavLink to="/catalogo">Catálogo</NavLink>
          <NavLink to={session ? "/cuenta" : "/ingresar"}>{session ? "Mi cuenta" : "Ingresar"}</NavLink>
          {hasAdminRole && <NavLink to="/admin">Administrar</NavLink>}
          <NavLink to="/carrito" className="cart">Carrito <b aria-label={count === 1 ? "1 producto" : `${count} productos`}>{count}</b></NavLink>
        </nav>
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
