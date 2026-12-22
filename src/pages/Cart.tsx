import { Link } from "react-router-dom";
import { Empty, Failed, Loading, Picture, Totals } from "../components/ui";
import { useCartLines } from "../lib/cartLines";
import { useStore } from "../lib/store";
import { cop, useTitle } from "../lib/util";

export function Cart() {
  useTitle("Carrito");
  const { setQuantity, cart } = useStore();
  const c = useCartLines();
  if (cart.items.length === 0) return <Empty title="Tu carrito está vacío"><p>Lo que agregues se guarda en este navegador.</p><Link className="btn" to="/catalogo">Ver el catálogo</Link></Empty>;
  if (c.error) return <Failed error={c.error} retry={c.reload} />;
  if (!c.ready) return <Loading />;
  return (
    <div className="page split">
      <div>
        <h1>Carrito</h1>
        <ul className="lines">{c.lines.map((l) => (
          <li key={l.variantId}>
            <Picture path={l.product?.images[0]?.path} alt={l.product?.name ?? "Producto"} />
            <div>
              {l.product ? <Link to={`/producto/${l.product.slug}`}><strong>{l.product.name}</strong></Link> : <strong>Producto no disponible</strong>}
              {l.product && <small>{l.product.brand?.name} · {l.v?.size} · {l.v?.color}</small>}
              {l.product && !l.ok && <small className="warn">{l.v?.stock ? `Solo quedan ${l.v.stock}` : "Agotado"}</small>}
              <span className="qty">
                <button aria-label="Quitar una unidad" onClick={() => setQuantity(l.variantId, l.quantity - 1)}>−</button>
                <span aria-live="polite">{l.quantity}</span>
                <button aria-label="Agregar una unidad" disabled={l.quantity >= Math.min(10, l.v?.stock ?? 0)} onClick={() => setQuantity(l.variantId, l.quantity + 1)}>+</button>
                <button className="link" onClick={() => setQuantity(l.variantId, 0)}>Eliminar</button>
              </span>
            </div>
            <b>{l.product && cop(l.product.final_price_cop * l.quantity)}</b>
          </li>))}</ul>
      </div>
      <aside className="summary">
        <h2>Resumen</h2>
        <Totals subtotal={c.subtotal} discount={c.discount} shipping={c.shipping} total={c.total} />
        {c.valid ? <Link className="btn big" to="/checkout">Continuar con el pedido</Link> : <p className="warn">Ajusta los productos marcados para continuar.</p>}
        <p className="terms">No pagas ahora. Primero revisamos tu pedido.</p>
      </aside>
    </div>
  );
}
