-- Referencia, guardado completo de productos, edición de pedidos por aprobar y categorías de accesorios.
alter table public.products add column reference text check (char_length(reference) between 1 and 60);
-- Los productos anteriores quedan sin referencia hasta que se editen; no se repite dentro de una marca.
create unique index products_reference_key on public.products (brand_id, lower(reference));

alter table public.categories add column accessory boolean not null default false;
update public.categories set accessory = true where slug in ('gorras','relojes','perfumes','medias');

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
  lower(extensions.unaccent(p.name || ' ' || b.name || ' ' || c.name || ' ' || coalesce(p.reference, '') || ' ' || p.description)) as search_text,
  p.gender, p.wholesale_price_cop, p.wholesale_min, p.reference
from public.products p
join public.brands b on b.id = p.brand_id
join public.categories c on c.id = p.category_id;

-- ---------- Guardar producto (admin): datos, fotos y tallas, todo o nada ----------
-- p_variants: [{id?, size, color, color_hex, stock, expected}]. "expected" es el stock que veía el admin:
-- si no lo cambió, no se toca; si lo cambió y hubo una venta mientras tanto, se avisa.
create function public.save_product(
  p_id uuid, p_data jsonb, p_images text[], p_variants jsonb, p_removed uuid[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  d public.products;
  r record;
  v_old text[];
begin
  if not private.is_admin() then raise exception 'No autorizado.' using errcode = '42501'; end if;
  begin
    d := jsonb_populate_record(null::public.products, p_data - 'id' - 'final_price_cop');
  exception when others then
    raise exception 'Revisa los datos del producto: hay un valor inválido.' using errcode = 'P0001';
  end;
  d.name := trim(d.name); d.reference := trim(d.reference);
  if coalesce(d.name, '') = '' then raise exception 'Falta el nombre.' using errcode = 'P0001'; end if;
  if coalesce(d.reference, '') = '' then raise exception 'Falta la referencia.' using errcode = 'P0001'; end if;
  if d.brand_id is null then raise exception 'Falta la marca.' using errcode = 'P0001'; end if;
  if d.category_id is null then raise exception 'Falta la categoría.' using errcode = 'P0001'; end if;
  if d.gender is null then raise exception 'Falta el género.' using errcode = 'P0001'; end if;
  if d.price_cop is null then raise exception 'Falta el precio.' using errcode = 'P0001'; end if;
  if coalesce(cardinality(p_images), 0) = 0 then raise exception 'Agrega al menos una foto.' using errcode = 'P0001'; end if;
  if cardinality(p_images) > 12 then raise exception 'Puedes tener hasta 12 fotos por producto.' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(p_images) x where x is null or x !~ '^productos/[0-9a-f-]{36}\.(webp|png)$') then
    raise exception 'Hay una foto inválida.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.products x where x.brand_id = d.brand_id and lower(x.reference) = lower(d.reference) and x.id is distinct from p_id) then
    raise exception 'Ya hay un producto de esa marca con la referencia %.', d.reference using errcode = 'P0001'; end if;

  if v_id is null then
    insert into public.products (brand_id, category_id, name, slug, reference, description, price_cop, discount_percent,
      active, featured, gender, wholesale_price_cop, wholesale_min)
    values (d.brand_id, d.category_id, d.name, d.slug, d.reference, coalesce(d.description, ''), d.price_cop, coalesce(d.discount_percent, 0),
      coalesce(d.active, false), coalesce(d.featured, false), d.gender, d.wholesale_price_cop, d.wholesale_min)
    returning id into v_id;
  else
    update public.products set brand_id = d.brand_id, category_id = d.category_id, name = d.name, reference = d.reference,
      description = coalesce(d.description, ''), price_cop = d.price_cop, discount_percent = coalesce(d.discount_percent, 0),
      active = coalesce(d.active, false), featured = coalesce(d.featured, false), gender = d.gender,
      wholesale_price_cop = d.wholesale_price_cop, wholesale_min = d.wholesale_min
    where id = v_id;
    if not found then raise exception 'Este producto ya no existe.' using errcode = 'P0001'; end if;
  end if;

  -- Fotos: queda exactamente la lista recibida, en ese orden.
  select coalesce(array_agg(i.path), '{}') into v_old from public.product_images i where i.product_id = v_id and i.path <> all (p_images);
  delete from public.product_images i where i.product_id = v_id and i.path <> all (p_images);
  update public.product_images i set position = u.n from unnest(p_images) with ordinality u(path, n) where i.product_id = v_id and i.path = u.path;
  insert into public.product_images (product_id, path, position)
  select v_id, u.path, u.n from unnest(p_images) with ordinality u(path, n)
  where not exists (select 1 from public.product_images i where i.product_id = v_id and i.path = u.path);

  -- Tallas y colores
  delete from public.product_variants where product_id = v_id and id = any (coalesce(p_removed, '{}'));
  begin
    for r in select * from jsonb_to_recordset(p_variants) as x(id uuid, size text, color text, color_hex text, stock int, expected int) loop
      if r.stock is null then raise exception 'Escribe el stock de cada talla.' using errcode = 'P0001'; end if;
      if r.id is null then
        insert into public.product_variants (product_id, size, color, color_hex, stock)
        values (v_id, trim(r.size), trim(r.color), r.color_hex, r.stock);
      else
        update public.product_variants set color = trim(r.color), color_hex = r.color_hex where id = r.id and product_id = v_id;
        if not found then raise exception 'Una talla cambió mientras editabas. Recarga e inténtalo de nuevo.' using errcode = 'P0001'; end if;
        if r.stock is distinct from r.expected then
          update public.product_variants set stock = r.stock where id = r.id and stock = r.expected;
          if not found then raise exception 'El stock de % / % cambió mientras editabas (posible venta). Recarga e inténtalo de nuevo.', r.color, r.size using errcode = 'P0001'; end if;
          insert into public.audit_log (actor, action, entity, entity_id) values (auth.uid(), 'stock', 'product_variants', r.id::text);
        end if;
      end if;
    end loop;
  exception when unique_violation then
    raise exception 'Hay una talla repetida en el mismo color.' using errcode = 'P0001';
  end;
  if not exists (select 1 from public.product_variants where product_id = v_id) then
    raise exception 'Agrega al menos una talla.' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', v_id, 'removed_images', to_jsonb(v_old));
end $$;
revoke all on function public.save_product(uuid, jsonb, text[], jsonb, uuid[]) from public, anon;
grant execute on function public.save_product(uuid, jsonb, text[], jsonb, uuid[]) to authenticated;

-- ---------- Editar un pedido por aprobar (admin) ----------
-- p_items: lista final [{variant_id, quantity}] más [{item_id}] para conservar líneas cuya talla ya no existe.
-- Un producto sin cambios conserva su precio; si cambia alguna de sus tallas, todas sus líneas usan el precio actual.
create function public.edit_order(p_order uuid, p_items jsonb, p_shipping jsonb, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_target jsonb; v_keep bigint[]; v_changed uuid[] := '{}';
  v_subtotal bigint; v_final bigint; v_shipping int; v_settings public.store_settings;
  r record; v_wholesale boolean; v_unit int;
  s_name text := trim(coalesce(p_shipping ->> 'name', ''));
  s_phone text := trim(coalesce(p_shipping ->> 'phone', ''));
  s_dep text := trim(coalesce(p_shipping ->> 'department', ''));
  s_city text := trim(coalesce(p_shipping ->> 'city', ''));
  s_addr text := trim(coalesce(p_shipping ->> 'address', ''));
  s_notes text := trim(coalesce(p_shipping ->> 'notes', ''));
begin
  if not private.is_admin() then raise exception 'No autorizado.' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Pedido no encontrado.' using errcode = 'P0001'; end if;
  if o.status <> 'pendiente' then raise exception 'Solo puedes editar pedidos por aprobar.' using errcode = 'P0001'; end if;
  if char_length(coalesce(p_note, '')) > 500 then raise exception 'La nota es demasiado larga.' using errcode = 'P0001'; end if;
  if char_length(s_name) not between 3 and 120 then raise exception 'Escribe el nombre completo.' using errcode = 'P0001'; end if;
  if s_phone !~ '^\+?[0-9 ]{7,20}$' then raise exception 'Escribe un teléfono válido.' using errcode = 'P0001'; end if;
  if char_length(s_dep) not between 2 and 60 or char_length(s_city) not between 2 and 80 then
    raise exception 'Indica departamento y ciudad.' using errcode = 'P0001'; end if;
  if char_length(s_addr) not between 5 and 200 then raise exception 'Escribe una dirección válida.' using errcode = 'P0001'; end if;
  if char_length(s_notes) > 500 then raise exception 'Las notas son demasiado largas.' using errcode = 'P0001'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'El pedido debe tener al menos un producto. Si no va a continuar, recházalo.' using errcode = 'P0001'; end if;

  begin
    select coalesce(jsonb_object_agg(t.vid, t.qty), '{}') into v_target from (
      select (e ->> 'variant_id')::uuid as vid, sum((e ->> 'quantity')::int) as qty
      from jsonb_array_elements(p_items) e where e ->> 'variant_id' is not null group by 1) t;
    select coalesce(array_agg((e ->> 'item_id')::bigint), '{}') into v_keep
      from jsonb_array_elements(p_items) e where e ->> 'variant_id' is null and e ->> 'item_id' is not null;
  exception when others then
    raise exception 'Hay un producto inválido en el pedido.' using errcode = 'P0001';
  end;
  if exists (select 1 from jsonb_each_text(v_target) q where q.value is null or q.value::bigint not between 1 and 500) then
    raise exception 'La cantidad debe estar entre 1 y 500 por talla.' using errcode = 'P0001'; end if;

  -- Ajusta el stock solo por la diferencia, bloqueando en orden fijo.
  for r in
    select v.id, v.product_id, v.stock, v.size, v.color, p.name,
      coalesce((v_target ->> v.id::text)::int, 0)
        - coalesce((select sum(i.quantity) from public.order_items i where i.order_id = p_order and i.variant_id = v.id), 0)::int as delta
    from public.product_variants v join public.products p on p.id = v.product_id
    where v_target ? v.id::text or v.id in (select i.variant_id from public.order_items i where i.order_id = p_order)
    order by v.id for update of v
  loop
    if r.delta <> 0 then
      if r.stock < r.delta then
        raise exception 'Solo quedan % unidades más de % (% / %).', r.stock, r.name, r.size, r.color using errcode = 'P0001'; end if;
      update public.product_variants set stock = least(stock - r.delta, 100000) where id = r.id;
      v_changed := v_changed || r.product_id;
    end if;
  end loop;
  if (select count(*) from jsonb_object_keys(v_target)) <>
     (select count(*) from public.product_variants v where v_target ? v.id::text) then
    raise exception 'Una talla del pedido ya no existe. Recarga la página.' using errcode = 'P0001'; end if;

  delete from public.order_items i where i.order_id = p_order and i.variant_id is null and i.id <> all (v_keep);
  delete from public.order_items i using public.product_variants v
    where i.order_id = p_order and v.id = i.variant_id and v.product_id = any (v_changed);
  for r in
    select v.id, v.size, v.color, p.id as product_id, p.name, p.price_cop, p.final_price_cop, p.wholesale_price_cop, p.wholesale_min,
      b.name as brand, (v_target ->> v.id::text)::int as quantity,
      (select sum((v_target ->> v2.id::text)::int) from public.product_variants v2 where v2.product_id = p.id and v_target ? v2.id::text) as units,
      (select i.path from public.product_images i where i.product_id = p.id order by i.position, i.id limit 1) as image
    from public.product_variants v join public.products p on p.id = v.product_id join public.brands b on b.id = p.brand_id
    where v_target ? v.id::text and p.id = any (v_changed) order by v.id
  loop
    v_wholesale := coalesce(r.units >= r.wholesale_min and r.wholesale_price_cop < r.final_price_cop, false);
    v_unit := case when v_wholesale then r.wholesale_price_cop else r.final_price_cop end;
    insert into public.order_items (order_id, product_id, variant_id, product_name, brand_name, size, color, image_path,
      list_price_cop, unit_price_cop, quantity, wholesale)
    values (p_order, r.product_id, r.id, r.name, r.brand, r.size, r.color, r.image, r.price_cop, v_unit, r.quantity, v_wholesale);
  end loop;

  select sum(i.list_price_cop::bigint * i.quantity), sum(i.unit_price_cop::bigint * i.quantity) into v_subtotal, v_final
    from public.order_items i where i.order_id = p_order;
  if v_final is null then raise exception 'El pedido debe tener al menos un producto. Si no va a continuar, recházalo.' using errcode = 'P0001'; end if;
  v_shipping := o.shipping_cop;
  if cardinality(v_changed) > 0 or v_final <> o.subtotal_cop - o.discount_cop then
    select * into v_settings from public.store_settings where id;
    v_shipping := case when v_settings.free_shipping_from_cop is not null and v_final >= v_settings.free_shipping_from_cop
                       then 0 else v_settings.shipping_fee_cop end;
  end if;
  update public.orders set subtotal_cop = v_subtotal, discount_cop = v_subtotal - v_final, shipping_cop = v_shipping,
    total_cop = v_final + coalesce(v_shipping, 0), customer_name = s_name, customer_phone = s_phone, department = s_dep,
    city = s_city, address = s_addr, notes = s_notes where id = p_order;
  insert into public.order_events (order_id, status, note)
  values (p_order, 'pendiente', coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Actualizamos tu pedido.'));
  insert into public.audit_log (actor, action, entity, entity_id) values (auth.uid(), 'editar', 'orders', p_order::text);
end $$;
revoke all on function public.edit_order(uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.edit_order(uuid, jsonb, jsonb, text) to authenticated;
