import { maxUnits, unitPrice, wholesaleOf } from "./pricing";
import { useStore } from "./store";
import { must, supabase } from "./supabase";
import { shippingFor, useAsync } from "./util";

type Row = {
  id: string; size: string; color: string; stock: number; active: boolean;
  product: { id: string; wholesale_price_cop: number | null; wholesale_min: number | null; name: string; slug: string; active: boolean; price_cop: number; final_price_cop: number; brand: { name: string } | null; images: { path: string }[] } | null;
};

/** Precios y stock siempre frescos desde la base de datos; el carrito local solo guarda ids y cantidades. */
export function useCartLines() {
  const { cart, settings } = useStore();
  const ids = cart.items.map((i) => i.variantId).sort().join(",");
  const q = useAsync(async () => ids === "" ? [] : (await must(supabase.from("product_variants")
    .select("id,size,color,stock,active,product:products(id,name,slug,active,price_cop,final_price_cop,wholesale_price_cop,wholesale_min,brand:brands(name),images:product_images(path))")
    .in("id", ids.split(","))
    .order("position", { referencedTable: "product.product_images" }))) as unknown as Row[], [ids]);
  const found = cart.items.map((i) => {
    const v = q.data?.find((r) => r.id === i.variantId);
    const product = v?.active && v.product?.active ? v.product : null;
    const max = product && v ? Math.min(maxUnits(product), v.stock) : 0;
    return { ...i, v, product, max, ok: i.quantity <= max };
  });
  const lines = found.map((l) => {
    if (!l.product) return { ...l, unit: 0, wholesale: null, missing: 0 };
    // El mínimo al por mayor cuenta todas las tallas y colores del mismo producto.
    const units = found.reduce((n, o) => n + (o.product?.id === l.product!.id ? o.quantity : 0), 0);
    const wholesale = wholesaleOf(l.product);
    return { ...l, unit: unitPrice(l.product, units), wholesale, missing: wholesale ? Math.max(0, wholesale.min - units) : 0 };
  });
  const subtotal = lines.reduce((n, l) => n + (l.product?.price_cop ?? 0) * l.quantity, 0);
  const net = lines.reduce((n, l) => n + l.unit * l.quantity, 0);
  const shipping = settings ? shippingFor(net, settings) : null;
  const ready = !!q.data && !!settings && cart.items.every((i) => ids.includes(i.variantId));
  return {
    lines, subtotal, discount: subtotal - net, shipping, total: net + (shipping ?? 0),
    ready, error: q.error, reload: q.reload, valid: ready && lines.length > 0 && lines.every((l) => l.ok),
  };
}
