-- B'ONE · 3/3 · Avisos por correo y WhatsApp con webhook firmado (HMAC-SHA256)
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
create extension if not exists pgcrypto with schema extensions;

create table public.notifications (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.order_events (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  channel text not null check (channel in ('email','whatsapp')),
  audience text not null check (audience in ('cliente','dueno')),
  status text not null default 'pendiente' check (status in ('pendiente','enviando','enviado','fallido','omitido')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  unique (event_id, channel, audience) -- un aviso por evento: sin duplicados
);
create index notifications_pending_idx on public.notifications (next_attempt_at) where status in ('pendiente','enviando');
create index notifications_order_idx on public.notifications (order_id);
alter table public.notifications enable row level security;
grant select on public.notifications to authenticated;
create policy "admin ve avisos" on public.notifications for select to authenticated
  using ((select private.is_admin()));

create table private.app_config (key text primary key, value text not null);
alter table private.app_config enable row level security;

-- El secreto se genera aquí y nunca sale de la base de datos.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'notify_webhook_secret');

create function private.sign(p_message text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(p_message, s.decrypted_secret, 'sha256'), 'hex')
  from vault.decrypted_secrets s where s.name = 'notify_webhook_secret';
$$;
revoke all on function private.sign(text) from public;

create function private.dispatch_notifications() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_ts text := floor(extract(epoch from clock_timestamp()))::bigint::text;
  v_nonce text := gen_random_uuid()::text;
begin
  select value into v_url from private.app_config where key = 'notify_url';
  if v_url is null then return; end if;
  if not exists (select 1 from public.notifications
                 where status in ('pendiente','enviando') and next_attempt_at <= now()) then return; end if;
  perform net.http_post(
    url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','x-bone-timestamp', v_ts,
      'x-bone-nonce', v_nonce, 'x-bone-signature', private.sign(v_ts || '.' || v_nonce)));
end $$;
revoke all on function private.dispatch_notifications() from public;

create function private.enqueue_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (event_id, order_id, channel, audience)
  values (new.id, new.order_id, 'email', 'cliente');
  if new.by_customer then
    insert into public.notifications (event_id, order_id, channel, audience)
    values (new.id, new.order_id, 'email', 'dueno'), (new.id, new.order_id, 'whatsapp', 'dueno');
  end if;
  -- Un fallo al avisar nunca debe tumbar el pedido; el cron reintenta.
  begin perform private.dispatch_notifications(); exception when others then null; end;
  return null;
end $$;
revoke all on function private.enqueue_notifications() from public;
create trigger order_events_notify after insert on public.order_events
  for each row execute function private.enqueue_notifications();

-- ---------- Funciones exclusivas de la Edge Function (service_role) ----------
create function public.verify_webhook(p_timestamp text, p_nonce text, p_signature text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(p_timestamp, '') !~ '^[0-9]{10}$' or coalesce(p_nonce, '') !~ '^[0-9a-f-]{36}$'
     or coalesce(p_signature, '') !~ '^[0-9a-f]{64}$' then return false; end if;
  if abs(extract(epoch from now()) - p_timestamp::bigint) > 300 then return false; end if;
  -- Se comparan resúmenes para no filtrar información por tiempos.
  return coalesce(extensions.digest(private.sign(p_timestamp || '.' || p_nonce), 'sha256')
    = extensions.digest(p_signature, 'sha256'), false);
end $$;

create function public.claim_notifications(p_limit int default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  with picked as (
    select n.id from public.notifications n
    where n.status in ('pendiente','enviando') and n.next_attempt_at <= now()
    order by n.id limit least(p_limit, 50) for update skip locked
  ), upd as (
    update public.notifications n set status = 'enviando', attempts = n.attempts + 1,
      next_attempt_at = now() + interval '5 minutes'
    from picked where n.id = picked.id returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', u.id, 'channel', u.channel, 'audience', u.audience,
    'status', e.status, 'note', e.note,
    'order', to_jsonb(o) - 'idempotency_key' - 'user_id',
    'items', (select jsonb_agg(to_jsonb(i) order by i.id) from public.order_items i where i.order_id = o.id),
    'owner_email', c.notify_email, 'owner_whatsapp', c.notify_whatsapp) order by u.id), '[]')
  into v
  from upd u join public.order_events e on e.id = u.event_id
  join public.orders o on o.id = u.order_id cross join public.owner_contacts c;
  return v;
end $$;

create function public.finish_notification(p_id bigint, p_result text, p_error text default null) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set
    status = case when p_result in ('enviado','omitido') then p_result
                  when attempts >= 5 then 'fallido' else 'pendiente' end,
    next_attempt_at = now() + make_interval(mins => 5 * attempts * attempts),
    last_error = left(p_error, 200)
  where id = p_id and status = 'enviando';
$$;
revoke all on function public.verify_webhook(text, text, text) from public, anon, authenticated;
revoke all on function public.claim_notifications(int) from public, anon, authenticated;
revoke all on function public.finish_notification(bigint, text, text) from public, anon, authenticated;
grant execute on function public.verify_webhook(text, text, text) to service_role;
grant execute on function public.claim_notifications(int) to service_role;
grant execute on function public.finish_notification(bigint, text, text) to service_role;

select cron.schedule('bone-reintentar-avisos', '*/5 * * * *', 'select private.dispatch_notifications()');
