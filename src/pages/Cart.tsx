import { Link } from "react-router-dom";
import { Empty, Failed, Loading, Picture, Totals } from "../components/ui";
import { photosFor } from "../lib/photos";
import { Quantity } from "../components/Quantity";
import { useCartLines } from "../lib/cartLines";
import { useStore } from "../lib/store";
import { describe, cop, useTitle } from "../lib/util";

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
            <Picture path={photosFor(l.product?.images ?? [], l.v?.color)[0]?.path} alt={l.product?.name ?? "Producto"} />
            <div>
              {l.product ? <Link to={`/producto/${l.product.slug}`}><strong>{l.product.name}</strong></Link> : <strong>Producto no disponible</strong>}
              {l.product && <small>{[l.product.brand?.name, l.v && describe(l.v)].filter(Boolean).join(" · ")}</small>}
              {l.product && !l.ok && <small className="warn">{!l.v?.stock ? "Agotado" : l.v.stock < l.quantity ? `Solo quedan ${l.v.stock}` : `Máximo ${l.max} por talla`}</small>}
              {l.wholesale && (l.missing > 0
                ? <small>Agrega {l.missing} {l.missing === 1 ? "unidad" : "unidades"} más de este producto y cada una queda en {cop(l.wholesale.price)}</small>
                : <small className="deal">Precio al por mayor: {cop(l.unit)} c/u</small>)}
              <Quantity value={l.quantity} max={l.max} label={`Cantidad de ${l.product?.name ?? "producto"}`} onChange={(n) => setQuantity(l.variantId, n)} onRemove={() => setQuantity(l.variantId, 0)} />
            </div>
            <b>{l.product && cop(l.unit * l.quantity)}</b>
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
