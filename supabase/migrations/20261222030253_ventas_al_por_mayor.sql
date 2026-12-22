-- Precio al por mayor por producto: se aplica al llegar al mínimo de unidades (suma de tallas y colores). NULL = no tiene.
alter table public.products
  add column wholesale_price_cop int check (wholesale_price_cop >= 100),
  add column wholesale_min int check (wholesale_min between 2 and 500),
  add constraint products_wholesale_check check (
    (wholesale_price_cop is null) = (wholesale_min is null)
    and (wholesale_price_cop is null or wholesale_price_cop < price_cop));

-- El tope de 10 unidades por talla se mantiene en productos sin precio al por mayor (lo valida create_order).
alter table public.order_items
  add column wholesale boolean not null default false,
  drop constraint order_items_quantity_check,
  add constraint order_items_quantity_check check (quantity between 1 and 500);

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
  p.gender, p.wholesale_price_cop, p.wholesale_min
from public.products p
join public.brands b on b.id = p.brand_id
join public.categories c on c.id = p.category_id;

-- Igual que antes, más el precio al por mayor. Conserva los permisos existentes.
create or replace function public.create_order(
  p_key uuid, p_items jsonb, p_shipping jsonb, p_terms_version text, p_expected_total bigint
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_order uuid;
  v_req jsonb;
  v_subtotal bigint := 0;
  v_final bigint := 0;
  v_shipping int;
  v_settings public.store_settings;
  v_found int := 0;
  r record;
  v_wholesale boolean;
  v_unit int;
  s_name text := trim(coalesce(p_shipping ->> 'name', ''));
  s_phone text := trim(coalesce(p_shipping ->> 'phone', ''));
  s_dep text := trim(coalesce(p_shipping ->> 'department', ''));
  s_city text := trim(coalesce(p_shipping ->> 'city', ''));
  s_addr text := trim(coalesce(p_shipping ->> 'address', ''));
  s_notes text := trim(coalesce(p_shipping ->> 'notes', ''));
begin
  if v_uid is null then raise exception 'Inicia sesión para hacer tu pedido.' using errcode = 'P0001'; end if;
  select u.email into v_email from auth.users u
    where u.id = v_uid and u.email_confirmed_at is not null;
  if v_email is null then raise exception 'Confirma tu correo antes de hacer un pedido.' using errcode = 'P0001'; end if;
  if p_key is null then raise exception 'Solicitud inválida.' using errcode = 'P0001'; end if;

  -- Un pedido a la vez por cliente; repetir la misma clave devuelve el mismo pedido.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  select id into v_order from public.orders where user_id = v_uid and idempotency_key = p_key;
  if found then return v_order; end if;

  if (select count(*) from public.orders where user_id = v_uid and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.orders where user_id = v_uid and status = 'pendiente') >= 5 then
    raise exception 'Tienes varios pedidos recientes. Espera a que los revisemos antes de crear otro.' using errcode = 'P0001';
  end if;

  if char_length(s_name) not between 3 and 120 then raise exception 'Escribe tu nombre completo.' using errcode = 'P0001'; end if;
  if s_phone !~ '^\+?[0-9 ]{7,20}$' then raise exception 'Escribe un teléfono válido.' using errcode = 'P0001'; end if;
  if char_length(s_dep) not between 2 and 60 or char_length(s_city) not between 2 and 80 then
    raise exception 'Indica departamento y ciudad.' using errcode = 'P0001'; end if;
  if char_length(s_addr) not between 5 and 200 then raise exception 'Escribe una dirección válida.' using errcode = 'P0001'; end if;
  if char_length(s_notes) > 500 then raise exception 'Las notas son demasiado largas.' using errcode = 'P0001'; end if;
  if coalesce(p_terms_version, '') = '' or char_length(p_terms_version) > 20 then
    raise exception 'Debes aceptar los términos.' using errcode = 'P0001'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Tu carrito está vacío o tiene demasiados productos.' using errcode = 'P0001'; end if;

  -- Normaliza a {variante: cantidad}, sumando repetidos.
  begin
    select jsonb_object_agg(t.vid, t.qty) into v_req from (
      select (e ->> 'variant_id')::uuid as vid, sum((e ->> 'quantity')::int) as qty
      from jsonb_array_elements(p_items) e group by 1) t;
  exception when others then
    raise exception 'Hay un producto inválido en tu carrito.' using errcode = 'P0001';
  end;
  if exists (select 1 from jsonb_each_text(v_req) q where q.value is null or q.value::bigint not between 1 and 500) then
    raise exception 'Puedes pedir entre 1 y 500 unidades de cada talla.' using errcode = 'P0001'; end if;

  insert into public.orders (user_id, idempotency_key, subtotal_cop, total_cop, customer_name,
    customer_email, customer_phone, department, city, address, notes, terms_version)
  values (v_uid, p_key, 0, 0, s_name, v_email, s_phone, s_dep, s_city, s_addr, s_notes, p_terms_version)
  returning id into v_order;

  -- Bloquea las variantes en orden fijo: sin sobreventa y sin interbloqueos.
  for r in
    select v.id, v.size, v.color, v.stock, p.id as product_id, p.name, p.price_cop, p.final_price_cop,
           p.wholesale_price_cop, p.wholesale_min,
           -- Unidades del producto en todo el pedido, sumando tallas y colores.
           (select sum(q2.value::int) from jsonb_each_text(v_req) q2
            join public.product_variants v2 on v2.id = q2.key::uuid where v2.product_id = p.id) as units,
           b.name as brand, q.value::int as quantity,
           (select i.path from public.product_images i where i.product_id = p.id order by i.position, i.id limit 1) as image
    from public.product_variants v
    join jsonb_each_text(v_req) q on q.key::uuid = v.id
    join public.products p on p.id = v.product_id
    join public.brands b on b.id = p.brand_id
    join public.categories c on c.id = p.category_id
    where v.active and p.active and b.active and c.active
    order by v.id
    for update of v
  loop
    v_found := v_found + 1;
    if r.wholesale_min is null and r.quantity > 10 then
      raise exception 'Puedes pedir entre 1 y 10 unidades de cada talla de %.', r.name using errcode = 'P0001';
    end if;
    -- El precio al por mayor solo se aplica si alcanza el mínimo y es mejor que el precio normal.
    v_wholesale := coalesce(r.units >= r.wholesale_min and r.wholesale_price_cop < r.final_price_cop, false);
    v_unit := case when v_wholesale then r.wholesale_price_cop else r.final_price_cop end;
    if r.stock < r.quantity then
      raise exception 'Solo quedan % unidades de % (% / %).', r.stock, r.name, r.size, r.color using errcode = 'P0001';
    end if;
    update public.product_variants set stock = stock - r.quantity where id = r.id;
    insert into public.order_items (order_id, product_id, variant_id, product_name, brand_name, size, color,
      image_path, list_price_cop, unit_price_cop, quantity, wholesale)
    values (v_order, r.product_id, r.id, r.name, r.brand, r.size, r.color, r.image,
      r.price_cop, v_unit, r.quantity, v_wholesale);
    v_subtotal := v_subtotal + r.price_cop::bigint * r.quantity;
    v_final := v_final + v_unit::bigint * r.quantity;
  end loop;
  if v_found <> (select count(*) from jsonb_object_keys(v_req)) then
    raise exception 'Un producto de tu carrito ya no está disponible. Actualiza el carrito.' using errcode = 'P0001'; end if;

  select * into v_settings from public.store_settings where id;
  v_shipping := case when v_settings.free_shipping_from_cop is not null and v_final >= v_settings.free_shipping_from_cop
                     then 0 else v_settings.shipping_fee_cop end;
  if p_expected_total is distinct from v_final + coalesce(v_shipping, 0) then
    raise exception 'Los precios cambiaron mientras comprabas. Revisa tu carrito y vuelve a confirmar.' using errcode = 'P0001'; end if;

  update public.orders set subtotal_cop = v_subtotal, discount_cop = v_subtotal - v_final,
    shipping_cop = v_shipping, total_cop = v_final + coalesce(v_shipping, 0) where id = v_order;
  insert into public.order_events (order_id, status, by_customer) values (v_order, 'pendiente', true);
  return v_order;
end $$;
