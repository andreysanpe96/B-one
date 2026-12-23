import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { errorText, imageUrl } from "../lib/supabase";
import { firstColor, photosFor } from "../lib/photos";
import { wholesaleOf } from "../lib/pricing";
import type { CatalogItem, Order, OrderStatus } from "../lib/types";
import { describe, cop, date, DOCS, PAYABLE, STATUS } from "../lib/util";
import { Mark } from "./Logo";
import { QuickAdd } from "./QuickAdd";

export const Loading = () => <p className="loading" role="status">Cargando…</p>;

export function Failed({ error, retry }: { error: unknown; retry?: () => void }) {
  return <div className="notice error" role="alert"><p>{errorText(error)}</p>{retry && <button className="btn small" onClick={retry}>Reintentar</button>}</div>;
}

export function Message({ kind = "error", children }: { kind?: "error" | "ok" | "info"; children: ReactNode }) {
  return children ? <div className={`notice ${kind}`} role={kind === "error" ? "alert" : "status"}>{children}</div> : null;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><h2>{title}</h2>{children}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function Picture({ path, alt, className = "" }: { path: string | null | undefined; alt: string; className?: string }) {
  return path
    ? <img className={`pic ${className}`} src={imageUrl(path)} alt={alt} loading="lazy" decoding="async" />
    : <span className={`pic none ${className}`} role="img" aria-label={`${alt}: sin foto`}><Mark /></span>;
}

export function Price({ list, final, discount }: { list: number; final: number; discount: number }) {
  return (
    <span className="price">
      <b>{cop(final)}</b>
      {discount > 0 && <><s aria-label={`Antes ${cop(list)}`}>{cop(list)}</s><em>−{discount}%</em></>}
    </span>
  );
}

export function ProductCard({ p }: { p: CatalogItem }) {
  const w = wholesaleOf(p);
  const [picked, setPicked] = useState("");
  const color = picked || firstColor(p.images, p.variants);
  return (
    <div className="card">
      <Link to={`/producto/${p.slug}`}>
        <span className="frame"><Picture path={photosFor(p.images, color)[0]?.path ?? p.image_path} alt={p.name} />{p.stock === 0 && <span className="sold">Agotado</span>}</span>
        {/* La marca solo se escribe si el nombre no la trae ya. */}
        {!p.name.toLowerCase().includes(p.brand_name.toLowerCase()) && <small>{p.brand_name}</small>}
        <strong>{p.name}</strong>
        {w && <small>{cop(w.price)} c/u desde {w.min} unidades</small>}
      </Link>
      <QuickAdd p={p} color={color} onColor={setPicked} price={<Price list={p.price_cop} final={p.final_price_cop} discount={p.discount_percent} />} />
    </div>
  );
}

export const StatusPill = ({ s }: { s: OrderStatus }) => <span className={`pill ${s}`}>{STATUS[s]}</span>;

/** Pago, aparte del estado. No se muestra si no hay nada que cobrar. */
export const PaidPill = ({ o }: { o: Pick<Order, "status" | "paid_at"> }) =>
  o.paid_at ? <span className="pill paid">Pagado</span> : PAYABLE.includes(o.status) ? <span className="pill unpaid">Pendiente de pago</span> : null;

/** Detalle compartido entre la vista del cliente y la del administrador. */
export function OrderDetail({ order }: { order: Order }) {
  return (
    <div className="order">
      <ul className="lines">
        {order.items.map((i) => (
          <li key={i.id}>
            <Picture path={i.image_path} alt={i.product_name} />
            <div><strong>{i.product_name}</strong><small>{[i.brand_name, describe(i)].filter(Boolean).join(" · ")}</small>{i.reference && <small>Ref. {i.reference}</small>}<small>{i.quantity} × {cop(i.unit_price_cop)}{i.wholesale && " · Precio al por mayor"}</small></div>
            <b>{cop(i.unit_price_cop * i.quantity)}</b>
          </li>
        ))}
      </ul>
      <Totals subtotal={order.subtotal_cop} discount={order.discount_cop} shipping={order.shipping_cop} total={order.total_cop} />
      <div className="after">
        <section>
          <h3>Entrega</h3>
          <dl className="facts">
            <div><dt>Recibe</dt><dd>{order.customer_name}</dd></div>
            {order.doc_number && <div><dt>Documento</dt><dd>{DOCS[order.doc_type ?? ""]?.label} {order.doc_number}</dd></div>}
            <div><dt>Celular</dt><dd>{order.customer_phone.replace(/^(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3")}</dd></div>
            <div><dt>Dirección</dt><dd>{order.address}<br />{order.city}, {order.department}</dd></div>
            {order.notes && <div><dt>Nota</dt><dd>{order.notes}</dd></div>}
          </dl>
        </section>
        <section>
          <h3>Historial</h3>
          <ol className="history">
            {order.events.map((e) => <li key={e.id}><b>{STATUS[e.status]}</b><small>{date(e.created_at)}</small>{e.note && <p>{e.note}</p>}</li>)}
          </ol>
        </section>
      </div>
    </div>
  );
}

export function Totals({ subtotal, discount, shipping, total }: { subtotal: number; discount: number; shipping: number | null; total: number }) {
  return (
    <dl className="totals">
      <div><dt>Subtotal</dt><dd>{cop(subtotal)}</dd></div>
      {discount > 0 && <div className="save"><dt>Descuentos</dt><dd>−{cop(discount)}</dd></div>}
      <div><dt>Envío</dt><dd>{shipping === null ? "Por confirmar" : shipping === 0 ? "Gratis" : cop(shipping)}</dd></div>
      <div className="sum"><dt>Total{shipping === null && " sin envío"}</dt><dd>{cop(total)}</dd></div>
    </dl>
  );
}
