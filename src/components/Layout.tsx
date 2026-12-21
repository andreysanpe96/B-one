import { useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useStore } from "../lib/store";

export const Logo = () => <span className="logo" aria-label="B'ONE">B<i />ONE</span>;

export function Layout() {
  const { count, session, hasAdminRole, settings } = useStore();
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
      <main id="contenido"><Outlet /></main>
      <footer>
        <Logo />
        <p>Envíos a toda Colombia.{settings?.contact_email && <><br /><a href={`mailto:${settings.contact_email}`}>{settings.contact_email}</a></>}</p>
        <nav aria-label="Legal"><Link to="/terminos">Términos y cambios</Link><Link to="/privacidad">Privacidad</Link></nav>
      </footer>
    </>
  );
}
