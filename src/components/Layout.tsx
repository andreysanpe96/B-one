import { useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ConsentGate } from "./ConsentGate";
import { useStore } from "../lib/store";
import { must, supabase } from "../lib/supabase";
import { useAsync } from "../lib/util";
import { Logo } from "./Logo";

/** Accesos rápidos. Mujer y Hombre incluyen lo unisex; Accesorios reúne las categorías marcadas así en el panel. */
function Sections() {
  const { pathname, search } = useLocation();
  const { data } = useAsync(async () => (await must(supabase.from("categories").select("slug").eq("active", true).eq("accessory", true).order("position"))) as { slug: string }[], []);
  const now = new URLSearchParams(search), genders = now.getAll("genero"), cats = now.getAll("categoria");
  const slugs = data?.map((c) => c.slug) ?? [];
  const links: [string, string, boolean][] = [
    ["Mujer", "/catalogo?genero=mujer&genero=unisex", genders.includes("mujer") && !genders.includes("hombre")],
    ["Hombre", "/catalogo?genero=hombre&genero=unisex", genders.includes("hombre") && !genders.includes("mujer")],
    ["Accesorios", `/catalogo?${slugs.map((s) => `categoria=${encodeURIComponent(s)}`).join("&")}`, slugs.length > 0 && cats.length === slugs.length && slugs.every((s) => cats.includes(s))],
  ];
  return <nav className="sections" aria-label="Secciones">{links.map(([t, to, on]) => <Link key={t} to={to} aria-current={on && pathname === "/catalogo" ? "page" : undefined}>{t}</Link>)}</nav>;
}

export function Layout() {
  const { count, session, hasAdminRole, needsConsent, settings } = useStore();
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
      <Sections />
      <main id="contenido">{needsConsent && !legal ? <ConsentGate /> : <Outlet />}</main>
      <footer className="foot">
        <Logo />
        <p>Envíos a toda Colombia.{settings?.contact_email && <><br /><a href={`mailto:${settings.contact_email}`}>{settings.contact_email}</a></>}</p>
        <nav aria-label="Tienda"><Link to="/catalogo">Catálogo</Link><Link to={session ? "/cuenta" : "/ingresar"}>{session ? "Mis pedidos" : "Ingresar"}</Link></nav>
        <nav aria-label="Legal"><Link to="/terminos">Términos y cambios</Link><Link to="/privacidad">Privacidad</Link></nav>
      </footer>
    </>
  );
}
