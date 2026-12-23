-- Pedidos sin cuenta. El cliente los ve con su enlace privado (el id del pedido, aleatorio de 122 bits).
alter table public.orders add column guest boolean not null default false;
create unique index orders_guest_key on public.orders (idempotency_key) where guest;

-- Freno de abusos: guarda un código derivado de la IP (no la IP) y se borra al día.
create table private.guest_log (
  order_id uuid primary key references public.orders (id) on delete cascade,
  ip_hash text not null, created_at timestamptz not null default now());
create index guest_log_ip_idx on private.guest_log (ip_hash, created_at);
alter table private.guest_log enable row level security;

-- El cálculo de create_order pasa a una función interna que usan las dos vías.
do $m$
declare v text := pg_get_functiondef('public.create_order(uuid,jsonb,jsonb,text,bigint)'::regprocedure); n text; r record;
begin
  for r in select * from (values
    ('public.create_order(p_key uuid', 'private.place_order(p_uid uuid, p_email text, p_guest boolean, p_key uuid'),
    ('v_uid uuid := auth.uid();', 'v_uid uuid := p_uid;'),
    ('v_email text;', 'v_email text := p_email;'),
    ('public.orders (user_id, idempotency_key,', 'public.orders (user_id, guest, idempotency_key,'),
    ('values (v_uid, p_key,', 'values (v_uid, p_guest, p_key,')) x(a, b) loop
    n := replace(v, r.a, r.b);
    if n = v then raise exception 'No se encontró: %', r.a; end if;
    v := n;
  end loop;
  n := regexp_replace(v, 'if v_uid is null then raise.*?if p_key is null', 'if p_key is null');
  if n = v then raise exception 'No se encontró la validación de sesión'; end if;
  execute n;
end $m$;
revoke all on function private.place_order(uuid, text, boolean, uuid, jsonb, jsonb, text, bigint) from public, anon, authenticated;

create or replace function public.create_order(
  p_key uuid, p_items jsonb, p_shipping jsonb, p_terms_version text, p_expected_total bigint
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para hacer tu pedido.' using errcode = 'P0001'; end if;
  select u.email into v_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null then raise exception 'Confirma tu correo antes de hacer un pedido.' using errcode = 'P0001'; end if;
  return private.place_order(auth.uid(), v_email, false, p_key, p_items, p_shipping, p_terms_version, p_expected_total);
end $$;

create function public.create_guest_order(
  p_key uuid, p_items jsonb, p_shipping jsonb, p_terms_version text, p_expected_total bigint
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid; v_units bigint;
  h jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  v_ip text := private.sign('ip:' || coalesce(h ->> 'cf-connecting-ip', trim(split_part(h ->> 'x-forwarded-for', ',', 1)), 'desconocida'));
  s_email text := lower(trim(coalesce(p_shipping ->> 'email', '')));
  s_phone text := right(regexp_replace(coalesce(p_shipping ->> 'phone', ''), '\D', '', 'g'), 10);
begin
  if auth.uid() is not null then
    return public.create_order(p_key, p_items, p_shipping, p_terms_version, p_expected_total); end if;
  if p_key is null then raise exception 'Solicitud inválida.' using errcode = 'P0001'; end if;
  if char_length(s_email) > 254 or s_email !~ '^[^@\s<>"]+@[^@\s<>"]+\.[a-z0-9-]{2,}$' then
    raise exception 'Escribe un correo válido.' using errcode = 'P0001'; end if;

  -- Uno a la vez: los límites no se saltan con solicitudes simultáneas. Repetir la clave devuelve el mismo pedido.
  perform pg_advisory_xact_lock(hashtextextended('pedidos-sin-cuenta', 0));
  select id into v_order from public.orders where guest and idempotency_key = p_key;
  if found then return v_order; end if;

  delete from private.guest_log where created_at < now() - interval '1 day';
  if (select count(*) from private.guest_log g where g.ip_hash = v_ip and g.created_at > now() - interval '1 hour') >= 5
     or (select count(*) from private.guest_log g where g.created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.orders o where o.guest and o.status = 'pendiente'
         and (o.customer_email = s_email or right(regexp_replace(o.customer_phone, '\D', '', 'g'), 10) = s_phone)) >= 3 then
    raise exception 'Hay varios pedidos recientes sin cuenta. Ingresa o crea una cuenta para continuar, o inténtalo más tarde.' using errcode = 'P0001'; end if;
  begin
    select sum((e ->> 'quantity')::int) into v_units from jsonb_array_elements(p_items) e;
  exception when others then
    raise exception 'Hay un producto inválido en tu carrito.' using errcode = 'P0001';
  end;
  if v_units > 30 then
    raise exception 'Sin cuenta puedes pedir hasta 30 unidades. Ingresa o crea una cuenta para pedir más.' using errcode = 'P0001'; end if;

  v_order := private.place_order(null, s_email, true, p_key, p_items, p_shipping, p_terms_version, p_expected_total);
  insert into private.guest_log (order_id, ip_hash) values (v_order, v_ip);
  return v_order;
end $$;

-- Ver con el enlace privado. Solo pedidos sin cuenta; sin correo y con el celular oculto salvo los últimos 4 números.
create function public.guest_order(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(o) - array['user_id', 'idempotency_key', 'customer_email', 'terms_version', 'updated_at']
    || jsonb_build_object('customer_phone', '••• ' || right(o.customer_phone, 4),
      'items', (select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]') from public.order_items i where i.order_id = o.id),
      'events', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'status', e.status, 'note', e.note, 'created_at', e.created_at) order by e.id), '[]')
                 from public.order_events e where e.order_id = o.id))
  from public.orders o where o.id = p_order and o.guest
$$;

create function public.cancel_guest_order(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set status = 'cancelado' where id = p_order and guest and status = 'pendiente';
  if not found then raise exception 'Este pedido ya no se puede cancelar desde aquí. Escríbenos.' using errcode = 'P0001'; end if;
  perform private.restock(p_order);
  insert into public.order_events (order_id, status, by_customer) values (p_order, 'cancelado', true);
end $$;

revoke all on function public.create_guest_order(uuid, jsonb, jsonb, text, bigint) from public;
revoke all on function public.guest_order(uuid) from public;
revoke all on function public.cancel_guest_order(uuid) from public;
grant execute on function public.create_guest_order(uuid, jsonb, jsonb, text, bigint) to anon, authenticated;
grant execute on function public.guest_order(uuid) to anon, authenticated;
grant execute on function public.cancel_guest_order(uuid) to anon, authenticated;
