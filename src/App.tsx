import { lazy, Suspense, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/Layout";
import { Loading } from "./components/ui";
import { Account, MyData, MyOrders } from "./pages/Account";
import { Forgot, Login, Reset, SignUp } from "./pages/Auth";
import { Cart } from "./pages/Cart";
import { Catalog } from "./pages/Catalog";
import { Checkout } from "./pages/Checkout";
import { Home } from "./pages/Home";
import { Privacy, Terms } from "./pages/Legal";
import { NotFound } from "./pages/NotFound";
import { OrderPage } from "./pages/OrderPage";
import { ProductPage } from "./pages/ProductPage";
import { PANEL } from "./lib/paths";

const Admin = lazy(() => import("./pages/admin/Admin"));

export default function App() {
  const { pathname } = useLocation();
  // Con llaves: scrollTo devuelve una promesa en navegadores recientes y React no debe recibirla.
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path={`${PANEL}/*`} element={<Admin />} />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="catalogo" element={<Catalog />} />
          <Route path="marca/:brand" element={<Catalog />} />
          <Route path="producto/:slug" element={<ProductPage />} />
          <Route path="carrito" element={<Cart />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="pedido/:id" element={<OrderPage />} />
          <Route path="cuenta" element={<Account />}>
            <Route index element={<MyOrders />} />
            <Route path="datos" element={<MyData />} />
          </Route>
          <Route path="ingresar" element={<Login />} />
          <Route path="registro" element={<SignUp />} />
          <Route path="recuperar" element={<Forgot />} />
          <Route path="restablecer" element={<Reset />} />
          <Route path="privacidad" element={<Privacy />} />
          <Route path="terminos" element={<Terms />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
