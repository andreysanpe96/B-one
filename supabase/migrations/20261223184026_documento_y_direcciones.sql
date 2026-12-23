-- Documento del cliente (para la factura y la entrega) y direcciones guardadas.
-- En los pedidos queda opcional: los anteriores no lo tienen y la tienda publicada sigue funcionando hasta actualizarse.
-- El formulario nuevo sí lo exige. Si llega uno, aquí se valida.
create function private.doc_ok(p_type text, p_number text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(case
    when p_type = '' then p_number = ''
    when p_type in ('CC', 'CE', 'PPT') then p_number ~ '^[0-9]{5,12}$'
    when p_type = 'PA' then p_number ~ '^[A-Z0-9]{5,15}$'
    when p_type = 'NIT' then p_number ~ '^[0-9]{8,10}(-[0-9])?$' end, false)
$$;
revoke all on function private.doc_ok(text, text) from public, anon;
grant execute on function private.doc_ok(text, text) to authenticated;

alter table public.orders
  add column doc_type text not null default '', add column doc_number text not null default '',
  add constraint orders_doc_ok check (private.doc_ok(doc_type, doc_number));
alter table public.profiles
  add column doc_type text not null default '', add column doc_number text not null default '',
  add constraint profiles_doc_ok check (private.doc_ok(doc_type, doc_number));
grant update (doc_type, doc_number) on public.profiles to authenticated;

-- ---------- Direcciones: cada cliente ve y cambia solo las suyas ----------
create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  label text not null default '' check (char_length(label) <= 40),
  department text not null check (char_length(department) between 2 and 60),
  city text not null check (char_length(city) between 2 and 80),
  address text not null check (char_length(address) between 5 and 200),
  used_at timestamptz not null default now(), -- la última usada sale elegida al comprar
  created_at timestamptz not null default now()
);
create index addresses_user_idx on public.addresses (user_id, used_at desc);
alter table public.addresses enable row level security;
revoke all on public.addresses from anon, authenticated;
grant select, delete on public.addresses to authenticated;
grant insert (label, department, city, address) on public.addresses to authenticated;
grant update (label, department, city, address, used_at) on public.addresses to authenticated;
create policy "ver mis direcciones" on public.addresses for select to authenticated using (user_id = (select auth.uid()));
create policy "agregar mis direcciones" on public.addresses for insert to authenticated with check (user_id = (select auth.uid()));
create policy "editar mis direcciones" on public.addresses for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "borrar mis direcciones" on public.addresses for delete to authenticated using (user_id = (select auth.uid()));

create function private.limit_addresses() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('direcciones:' || new.user_id::text, 0));
  if (select count(*) from public.addresses a where a.user_id = new.user_id) >= 10 then
    raise exception 'Puedes guardar hasta 10 direcciones. Elimina una para agregar otra.' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke all on function private.limit_addresses() from public, anon, authenticated;
create trigger addresses_limit before insert on public.addresses for each row execute function private.limit_addresses();

-- ---------- Registro: celular y documento pasan al perfil ----------
-- Un dato mal escrito se deja vacío; nunca impide crear la cuenta.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}');
  v text := left(coalesce(m ->> 'consent_version', ''), 20);
  v_phone text := trim(coalesce(m ->> 'phone', ''));
  v_type text := coalesce(m ->> 'doc_type', ''); v_doc text := coalesce(m ->> 'doc_number', '');
begin
  if v_phone !~ '^\+?[0-9 ]{7,20}$' then v_phone := ''; end if;
  if not private.doc_ok(v_type, v_doc) then v_type := ''; v_doc := ''; end if;
  insert into public.profiles (id, full_name, phone, doc_type, doc_number)
  values (new.id, left(coalesce(m ->> 'full_name', ''), 120), v_phone, v_type, v_doc);
  if v <> '' then
    insert into public.consents (user_id, document, version)
    values (new.id, 'privacidad', v), (new.id, 'terminos', v);
  end if;
  -- El documento no se queda en los datos de la sesión, solo en el perfil.
  if m ? 'doc_number' then
    begin
      update auth.users set raw_user_meta_data = raw_user_meta_data - array['doc_type', 'doc_number', 'phone'] where id = new.id;
    exception when others then null; end;
  end if;
  return new;
end $$;

-- ---------- Pedidos: guardar el documento ----------
do $m$
declare v text := pg_get_functiondef('private.place_order(uuid,text,boolean,uuid,jsonb,jsonb,text,bigint)'::regprocedure); n text; r record;
begin
  for r in select * from (values
    ('  s_name text := trim(coalesce(p_shipping ->> ''name'', ''''));',
     '  s_name text := trim(coalesce(p_shipping ->> ''name'', ''''));
  s_doc_type text := upper(trim(coalesce(p_shipping ->> ''doc_type'', '''')));
  s_doc text := upper(regexp_replace(coalesce(p_shipping ->> ''doc_number'', ''''), ''[\s.]'', '''', ''g''));'),
    ('  if char_length(s_dep) not between 2 and 60',
     '  if not private.doc_ok(s_doc_type, s_doc) then
    raise exception ''Revisa el tipo y el número de documento.'' using errcode = ''P0001''; end if;
  if char_length(s_dep) not between 2 and 60'),
    ('customer_email, customer_phone, department,', 'customer_email, doc_type, doc_number, customer_phone, department,'),
    ('s_name, v_email, s_phone,', 's_name, v_email, s_doc_type, s_doc, s_phone,')) x(a, b) loop
    n := replace(v, r.a, r.b);
    if n = v then raise exception 'No se encontró: %', r.a; end if;
    v := n;
  end loop;
  execute v;
end $m$;

-- El enlace privado de un pedido sin cuenta tampoco muestra el documento.
do $m$
declare v text := pg_get_functiondef('public.guest_order(uuid)'::regprocedure); n text;
begin
  n := replace(v, '''customer_email'', ''terms_version''', '''customer_email'', ''doc_type'', ''doc_number'', ''terms_version''');
  if n = v then raise exception 'No se encontró la lista de datos ocultos'; end if;
  execute n;
end $m$;
