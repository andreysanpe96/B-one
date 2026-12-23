import type { Section } from "./menu";

export type Brand = { id: string; name: string; slug: string; description: string; logo_path: string | null; position: number; active: boolean };
export type Category = { id: string; name: string; slug: string; position: number; active: boolean; section: Section | null; on_home: boolean; home_products: boolean };
export type CatalogItem = {
  id: string; name: string; slug: string; price_cop: number; discount_percent: number; final_price_cop: number;
  featured: boolean; active: boolean; brand_id: string; brand_name: string; brand_slug: string;
  variants: Pick<Variant, "id" | "size" | "color" | "color_hex" | "stock" | "active">[];
  images: Omit<ProductImage, "id">[];
  category_name: string; category_slug: string; image_path: string | null; sizes: string[]; stock: number; gender: string | null;
  wholesale_price_cop: number | null; wholesale_min: number | null; reference: string | null;
};
export type Variant = { id: string; product_id: string; size: string; color: string; color_hex: string | null; color_ref: string | null; barcode: string | null; stock: number; active: boolean };
/** Sin color, la foto sirve para todos los colores. */
export type ProductImage = { id: string; path: string; position: number; color: string | null };
export type Product = {
  id: string; brand_id: string; category_id: string; name: string; slug: string; reference: string | null; description: string;
  price_cop: number; discount_percent: number; final_price_cop: number; active: boolean; featured: boolean; gender: string | null;
  wholesale_price_cop: number | null; wholesale_min: number | null;
};
export type Settings = {
  whatsapp_number: string; contact_email: string; shipping_fee_cop: number | null; free_shipping_from_cop: number | null;
  legal_name: string; tax_id: string; address: string; home: unknown;
};
export type OrderStatus = "pendiente" | "aprobado" | "preparando" | "enviado" | "entregado" | "rechazado" | "cancelado";
export type OrderItem = {
  id: number; variant_id: string | null; reference: string | null; product_name: string; brand_name: string; size: string; color: string; image_path: string | null;
  list_price_cop: number; unit_price_cop: number; quantity: number; wholesale: boolean;
};
export type Order = {
  id: string; number: number; status: OrderStatus; subtotal_cop: number; discount_cop: number; shipping_cop: number | null;
  total_cop: number; customer_name: string; customer_email?: string; customer_phone: string; doc_type?: string; doc_number?: string; department: string; city: string;
  address: string; notes: string; created_at: string; paid_at: string | null; guest: boolean; items: OrderItem[];
  events: { id: number; status: OrderStatus; note: string; created_at: string }[];
};
