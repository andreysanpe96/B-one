import { useStore } from "./store";
import { must, supabase } from "./supabase";
import { shippingFor, useAsync } from "./util";

type Row = {
  id: string; size: string; color: string; stock: number; active: boolean;
  product: { name: string; slug: string; active: boolean; price_cop: number; final_price_cop: number; brand: { name: string } | null; images: { path: string }[] } | null;
};

/** Precios y stock siempre frescos desde la base de datos; el carrito local solo guarda ids y cantidades. */
export function useCartLines() {
  const { cart, settings } = useStore();
  const ids = cart.items.map((i) => i.variantId).sort().join(",");
  const q = useAsync(async () => ids === "" ? [] : (await must(supabase.from("product_variants")
    .select("id,size,color,stock,active,product:products(name,slug,active,price_cop,final_price_cop,brand:brands(name),images:product_images(path))")
    .in("id", ids.split(","))
    .order("position", { referencedTable: "product.product_images" }))) as unknown as Row[], [ids]);
  const lines = cart.items.map((i) => {
    const v = q.data?.find((r) => r.id === i.variantId);
    const product = v?.active && v.product?.active ? v.product : null;
    return { ...i, v, product, ok: !!product && !!v && v.stock >= i.quantity };
  });
  const sum = (k: "price_cop" | "final_price_cop") => lines.reduce((n, l) => n + (l.product?.[k] ?? 0) * l.quantity, 0);
  const [subtotal, net] = [sum("price_cop"), sum("final_price_cop")];
  const shipping = settings ? shippingFor(net, settings) : null;
  const ready = !!q.data && !!settings && cart.items.every((i) => ids.includes(i.variantId));
  return {
    lines, subtotal, discount: subtotal - net, shipping, total: net + (shipping ?? 0),
    ready, error: q.error, reload: q.reload, valid: ready && lines.length > 0 && lines.every((l) => l.ok),
  };
}
