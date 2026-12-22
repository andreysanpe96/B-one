import type { Product } from "./types";

/** Las mismas reglas que create_order en la base de datos, que es la que decide. Aquí solo sirven para mostrar. */
type Priced = Pick<Product, "final_price_cop" | "wholesale_price_cop" | "wholesale_min">;

/** Precio y mínimo al por mayor, solo si mejora el precio normal. */
export const wholesaleOf = (p: Priced) =>
  p.wholesale_price_cop != null && p.wholesale_min != null && p.wholesale_price_cop < p.final_price_cop
    ? { price: p.wholesale_price_cop, min: p.wholesale_min } : null;

/** `units` son todas las unidades del producto en el carrito, sumando tallas y colores. */
export function unitPrice(p: Priced, units: number) {
  const w = wholesaleOf(p);
  return w && units >= w.min ? w.price : p.final_price_cop;
}

/** Máximo de unidades por talla en un pedido. */
export const maxUnits = (p: Priced) => (p.wholesale_min != null ? 500 : 10);
