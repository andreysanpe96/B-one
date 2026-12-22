-- Género del producto para filtrar el catálogo. NULL = sin definir.
alter table public.products add column gender text check (gender in ('hombre', 'mujer', 'unisex', 'ninos'));

-- Misma vista de catálogo con la columna nueva al final. Respeta RLS de quien consulta.
create or replace view public.catalog with (security_invoker = true) as
select p.id, p.name, p.slug, p.price_cop, p.discount_percent, p.final_price_cop,
  p.featured, p.active, p.created_at,
  b.id as brand_id, b.name as brand_name, b.slug as brand_slug,
  c.name as category_name, c.slug as category_slug,
  (select i.path from public.product_images i where i.product_id = p.id order by i.position, i.id limit 1) as image_path,
  coalesce((select array_agg(distinct v.size) from public.product_variants v
            where v.product_id = p.id and v.active and v.stock > 0), '{}') as sizes,
  coalesce((select sum(v.stock) from public.product_variants v
            where v.product_id = p.id and v.active), 0)::int as stock,
  lower(extensions.unaccent(p.name || ' ' || b.name || ' ' || c.name || ' ' || p.description)) as search_text,
  p.gender
from public.products p
join public.brands b on b.id = p.brand_id
join public.categories c on c.id = p.category_id;
