import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Loading } from "../../components/ui";
import { useStore } from "../../lib/store";
import { supabase } from "../../lib/supabase";
import { useAsync, useTitle } from "../../lib/util";
import { NotFound } from "../NotFound";
import { AdminBrands, AdminCategories } from "./Brands";
import { AdminFront } from "./Front";
import { MfaGate } from "./Mfa";
import { AdminOrder, AdminOrders } from "./Orders";
import { AdminProduct } from "./ProductEditor";
import { AdminProducts } from "./Products";
import { AdminScan } from "./Scan";
import { AdminSettings } from "./Settings";
import { Side } from "./Side";
import { PANEL } from "../../lib/paths";

/** Estas comprobaciones son solo de interfaz. La base de datos exige rol admin + segundo factor en cada operación. */
export default function Admin() {
  useTitle("Administración");
  const { ready, session, hasAdminRole } = useStore();
  if (!ready) return <Loading />;
  if (!session) return <Navigate to={`/ingresar?volver=${PANEL}`} replace />;
  if (!hasAdminRole) return <NotFound />;
  return (
    <MfaGate>
      <Desk />
    </MfaGate>
  );
}

function Desk() {
  // Se vuelve a contar al cambiar de pantalla, al volver a la pestaña y al cambiar el estado de un pedido.
  const { pathname } = useLocation();
  const { data: pending, reload } = useAsync(async () => (await supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "pendiente")).count ?? 0, [pathname]);
  useEffect(() => { window.addEventListener("focus", reload); return () => window.removeEventListener("focus", reload); }, [reload]);
  return (
    <div className="desk">
      <Side pending={pending ?? 0} />
      <main>
        <Routes>
          <Route index element={<Navigate to={`${PANEL}/pedidos`} replace />} />
          <Route path="portada" element={<AdminFront />} />
          <Route path="pedidos" element={<AdminOrders onRefresh={reload} />} />
          <Route path="pedidos/:id" element={<AdminOrder onChange={reload} />} />
          <Route path="productos" element={<AdminProducts />} />
          <Route path="productos/:id" element={<AdminProduct />} />
          <Route path="escanear" element={<AdminScan />} />
          <Route path="marcas" element={<AdminBrands />} />
          <Route path="categorias" element={<AdminCategories />} />
          <Route path="ajustes" element={<AdminSettings />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </div>
  );
}
