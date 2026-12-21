-- B'ONE · 2/3 · Pedidos: todo el cálculo ocurre aquí, nunca en el navegador
create type public.order_status as enum
  ('pendiente','aprobado','preparando','enviado','entregado','rechazado','cancelado');

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  user_id uuid references auth.users (id) on delete set null,
  idempotency_key uuid not null,
  status public.order_status not null default 'pendiente',
  subtotal_cop bigint not null check (subtotal_cop >= 0),
  discount_cop bigint not null default 0 check (discount_cop >= 0),
  shipping_cop int check (shipping_cop >= 0),
  total_cop bigint not null check (total_cop >= 0),
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  department text not null,
  city text not null,
  address text not null,
  notes text not null default '',
  terms_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_user_idx on public.orders (user_id, created_at desc);

create table public.order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  variant_id uuid references public.product_variants (id) on delete set null,
  product_name text not null,
  brand_name text not null,
  size text not null,
  color text not null,
  image_path text,
  list_price_cop int not null,
  unit_price_cop int not null,
  quantity int not null check (quantity between 1 and 10)
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);
create index order_items_variant_idx on public.order_items (variant_id);

create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  status public.order_status not null,
  note text not null default '',
  by_customer boolean not null default false,
  created_at timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
-- Solo lectura. Crear o cambiar pedidos únicamente por las funciones de abajo.
grant select on public.orders, public.order_items, public.order_events to authenticated;
create policy "ver mis pedidos o admin" on public.orders for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "ver items de pedidos visibles" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));
create policy "ver eventos de pedidos visibles" on public.order_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));
create trigger orders_touch before update on public.orders
  for each row execute function private.touch_updated_at();

-- ---------- Crear pedido ----------
-- p_expected_total solo se COMPARA con el total calculado, para avisar si un precio cambió.
create function public.create_order(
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
  if exists (select 1 from jsonb_each_text(v_req) q where q.value is null or q.value::bigint not between 1 and 10) then
    raise exception 'Puedes pedir entre 1 y 10 unidades de cada producto.' using errcode = 'P0001'; end if;

  insert into public.orders (user_id, idempotency_key, subtotal_cop, total_cop, customer_name,
    customer_email, customer_phone, department, city, address, notes, terms_version)
  values (v_uid, p_key, 0, 0, s_name, v_email, s_phone, s_dep, s_city, s_addr, s_notes, p_terms_version)
  returning id into v_order;

  -- Bloquea las variantes en orden fijo: sin sobreventa y sin interbloqueos.
  for r in
    select v.id, v.size, v.color, v.stock, p.id as product_id, p.name, p.price_cop, p.final_price_cop,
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
    if r.stock < r.quantity then
      raise exception 'Solo quedan % unidades de % (% / %).', r.stock, r.name, r.size, r.color using errcode = 'P0001';
    end if;
    update public.product_variants set stock = stock - r.quantity where id = r.id;
    insert into public.order_items (order_id, product_id, variant_id, product_name, brand_name, size, color,
      image_path, list_price_cop, unit_price_cop, quantity)
    values (v_order, r.product_id, r.id, r.name, r.brand, r.size, r.color, r.image,
      r.price_cop, r.final_price_cop, r.quantity);
    v_subtotal := v_subtotal + r.price_cop::bigint * r.quantity;
    v_final := v_final + r.final_price_cop::bigint * r.quantity;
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

create function private.restock(p_order uuid) returns void
language sql security definer set search_path = '' as $$
  update public.product_variants v set stock = least(v.stock + i.quantity, 100000)
  from public.order_items i where i.order_id = p_order and i.variant_id = v.id;
$$;
revoke all on function private.restock(uuid) from public;

-- ---------- Cambiar estado (admin) ----------
create function public.update_order_status(
  p_order uuid, p_status public.order_status, p_note text default '', p_shipping_cop int default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_ok boolean;
begin
  if not private.is_admin() then raise exception 'No autorizado.' using errcode = '42501'; end if;
  if char_length(coalesce(p_note, '')) > 500 then raise exception 'La nota es demasiado larga.' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Pedido no encontrado.' using errcode = 'P0001'; end if;
  v_ok := case o.status
    when 'pendiente' then p_status in ('aprobado','rechazado','cancelado')
    when 'aprobado' then p_status in ('preparando','cancelado')
    when 'preparando' then p_status in ('enviado','cancelado')
    when 'enviado' then p_status in ('entregado','cancelado')
    else false end;
  if not v_ok then raise exception 'No se puede pasar de % a %.', o.status, p_status using errcode = 'P0001'; end if;
  if p_status = 'aprobado' and o.shipping_cop is null then
    if p_shipping_cop is null or p_shipping_cop not between 0 and 1000000 then
      raise exception 'Indica el costo de envío para aprobar.' using errcode = 'P0001'; end if;
    update public.orders set shipping_cop = p_shipping_cop, total_cop = total_cop + p_shipping_cop where id = p_order;
  end if;
  update public.orders set status = p_status where id = p_order;
  if p_status in ('rechazado','cancelado') then perform private.restock(p_order); end if;
  insert into public.order_events (order_id, status, note) values (p_order, p_status, trim(coalesce(p_note, '')));
  insert into public.audit_log (actor, action, entity, entity_id)
  values (auth.uid(), 'estado:' || p_status, 'orders', p_order::text);
end $$;

-- ---------- Cancelar (cliente, solo si sigue pendiente) ----------
create function public.cancel_my_order(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set status = 'cancelado'
  where id = p_order and user_id = auth.uid() and status = 'pendiente';
  if not found then raise exception 'Este pedido ya no se puede cancelar desde aquí. Escríbenos.' using errcode = 'P0001'; end if;
  perform private.restock(p_order);
  insert into public.order_events (order_id, status, by_customer) values (p_order, 'cancelado', true);
end $$;

-- ---------- Ajustar inventario (admin) ----------
create function public.set_stock(p_variant uuid, p_expected int, p_new int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'No autorizado.' using errcode = '42501'; end if;
  if p_new is null or p_new not between 0 and 100000 then raise exception 'Cantidad inválida.' using errcode = 'P0001'; end if;
  update public.product_variants set stock = p_new where id = p_variant and stock = p_expected;
  if not found then raise exception 'El stock cambió mientras editabas (posible venta). Recarga e inténtalo de nuevo.' using errcode = 'P0001'; end if;
  insert into public.audit_log (actor, action, entity, entity_id)
  values (auth.uid(), 'stock', 'product_variants', p_variant::text);
end $$;

revoke all on function public.create_order(uuid, jsonb, jsonb, text, bigint) from public, anon;
revoke all on function public.update_order_status(uuid, public.order_status, text, int) from public, anon;
revoke all on function public.cancel_my_order(uuid) from public, anon;
revoke all on function public.set_stock(uuid, int, int) from public, anon;
grant execute on function public.create_order(uuid, jsonb, jsonb, text, bigint) to authenticated;
grant execute on function public.update_order_status(uuid, public.order_status, text, int) to authenticated;
grant execute on function public.cancel_my_order(uuid) to authenticated;
grant execute on function public.set_stock(uuid, int, int) to authenticated;
