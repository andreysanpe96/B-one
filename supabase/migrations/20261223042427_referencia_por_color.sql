-- Referencia por color. La final es "referencia del producto-referencia del color" (00001-NEG).
alter table public.product_variants add column color_ref text check (char_length(color_ref) between 1 and 20);
-- Copia en el pedido: no cambia si después se edita el producto.
alter table public.order_items add column reference text;

-- El buscador encuentra también las referencias finales.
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
  lower(extensions.unaccent(p.name || ' ' || b.name || ' ' || c.name || ' ' || coalesce(p.reference, '') || ' '
    || coalesce((select string_agg(distinct concat_ws('-', p.reference, v.color_ref), ' ') from public.product_variants v
                 where v.product_id = p.id and v.color_ref is not null), '') || ' ' || p.description)) as search_text,
  p.gender, p.wholesale_price_cop, p.wholesale_min, p.reference
from public.products p
join public.brands b on b.id = p.brand_id
join public.categories c on c.id = p.category_id;

-- Cambia solo las líneas necesarias de las funciones existentes y falla si alguna no se encuentra.
do $m$
declare v_def text; v_new text; f record; r record;
begin
  for f in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('create_order', 'edit_order', 'save_product') loop
    v_def := pg_get_functiondef(f.oid);
    for r in select * from (values
      ('order', 'private.variant_image(p.id, v.color) as image', 'private.variant_image(p.id, v.color) as image, nullif(concat_ws(''-'', p.reference, v.color_ref), '''') as reference'),
      ('order', 'brand_name, size, color,', 'brand_name, reference, size, color,'),
      ('order', 'r.brand, r.size, r.color,', 'r.brand, r.reference, r.size, r.color,'),
      ('product', 'color_hex text, stock int, expected int)', 'color_hex text, color_ref text, stock int, expected int)'),
      ('product', '(product_id, size, color, color_hex, stock)', '(product_id, size, color, color_hex, color_ref, stock)'),
      ('product', 'r.color_hex, r.stock)', 'r.color_hex, nullif(trim(r.color_ref), ''''), r.stock)'),
      -- Si no llega (página abierta antes del cambio), se conserva la que había; vacía la borra.
      ('product', 'color_hex = r.color_hex where', 'color_hex = r.color_hex, color_ref = case when r.color_ref is null then color_ref else nullif(trim(r.color_ref), '''') end where'),
      ('product', '  if not exists (select 1 from public.product_variants where product_id = v_id) then', $x$  if exists (select 1 from public.product_variants where product_id = v_id and color_ref is not null
             group by lower(color_ref) having count(distinct color) > 1) then
    raise exception 'Hay una referencia de color repetida.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.product_variants where product_id = v_id) then$x$)
    ) as x(kind, a, b) where f.proname like '%' || x.kind loop
      v_new := replace(v_def, r.a, r.b);
      if v_new = v_def then raise exception 'No se encontró "%" en %', r.a, f.proname; end if;
      v_def := v_new;
    end loop;
    execute v_def;
  end loop;
end $m$;
