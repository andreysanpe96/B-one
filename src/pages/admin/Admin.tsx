import { NavLink, Route, Routes, Navigate, Link } from "react-router-dom";
import { Logo } from "../../components/Logo";
import { Loading } from "../../components/ui";
import { useStore } from "../../lib/store";
import { supabase } from "../../lib/supabase";
import { useTitle } from "../../lib/util";
import { NotFound } from "../NotFound";
import { AdminBrands, AdminCategories } from "./Brands";
import { AdminFront } from "./Front";
import { MfaGate } from "./Mfa";
import { AdminOrder, AdminOrders } from "./Orders";
import { AdminProduct } from "./ProductEditor";
import { AdminProducts } from "./Products";
import { AdminScan } from "./Scan";
import { AdminSettings } from "./Settings";

/** Estas comprobaciones son solo de interfaz. La base de datos exige rol admin + segundo factor en cada operación. */
export default function Admin() {
  useTitle("Administración");
  const { ready, session, hasAdminRole } = useStore();
  if (!ready) return <Loading />;
  if (!session) return <Navigate to="/ingresar?volver=/admin" replace />;
  if (!hasAdminRole) return <NotFound />;
  return (
    <MfaGate>
      <header className="top admin">
        <Link to="/"><Logo /></Link>
        <nav aria-label="Administración">
          <NavLink to="/admin" end>Portada</NavLink>
          <NavLink to="/admin/pedidos">Pedidos</NavLink>
          <NavLink to="/admin/productos">Productos</NavLink>
          <NavLink to="/admin/escanear">Escanear</NavLink>
          <NavLink to="/admin/marcas">Marcas</NavLink>
          <NavLink to="/admin/categorias">Categorías</NavLink>
          <NavLink to="/admin/ajustes">Ajustes</NavLink>
          <button className="link" onClick={() => supabase.auth.signOut()}>Salir</button>
        </nav>
      </header>
      <main>
        <Routes>
          <Route index element={<AdminFront />} />
          <Route path="pedidos" element={<AdminOrders />} />
          <Route path="pedidos/:id" element={<AdminOrder />} />
          <Route path="productos" element={<AdminProducts />} />
          <Route path="productos/:id" element={<AdminProduct />} />
          <Route path="escanear" element={<AdminScan />} />
          <Route path="marcas" element={<AdminBrands />} />
          <Route path="categorias" element={<AdminCategories />} />
          <Route path="ajustes" element={<AdminSettings />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </MfaGate>
  );
}
