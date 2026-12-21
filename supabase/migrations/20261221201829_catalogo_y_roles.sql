-- B'ONE · 1/3 · Roles, perfiles, catálogo y configuración
create extension if not exists unaccent with schema extensions;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- Nada queda expuesto por omisión: cada permiso se otorga explícitamente.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;

-- ---------- Roles ----------
create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin')),
  created_at timestamptz not null default now()
);
alter table public.user_roles enable row level security;
grant select on public.user_roles to authenticated;
create policy "ver mi rol" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()));
-- Sin políticas de escritura: los admin se asignan solo desde SQL.

-- Admin = tiene el rol Y completó el segundo factor (aal2) en esta sesión.
create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
     and exists (select 1 from public.user_roles r
                 where r.user_id = (select auth.uid()) and r.role = 'admin');
$$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- ---------- Perfiles y consentimiento ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text not null default '' check (phone ~ '^[0-9+ ]{0,20}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
create policy "ver mi perfil" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "editar mi perfil" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  document text not null check (document in ('privacidad', 'terminos')),
  version text not null check (char_length(version) <= 20),
  accepted_at timestamptz not null default now(),
  unique (user_id, document, version)
);
alter table public.consents enable row level security;
grant select on public.consents to authenticated;
create policy "ver mis consentimientos" on public.consents for select to authenticated
  using (user_id = (select auth.uid()));

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v text := left(coalesce(new.raw_user_meta_data ->> 'consent_version', ''), 20);
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120));
  if v <> '' then
    insert into public.consents (user_id, document, version)
    values (new.id, 'privacidad', v), (new.id, 'terminos', v);
  end if;
  return new;
end $$;
revoke all on function private.handle_new_user() from public;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------- Catálogo ----------
create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  description text not null default '' check (char_length(description) <= 500),
  logo_path text check (char_length(logo_path) <= 300),
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  position int not null default 0,
  active boolean not null default true
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands (id) on delete restrict,
  category_id uuid not null references public.categories (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 160),
  description text not null default '' check (char_length(description) <= 4000),
  price_cop int not null check (price_cop between 100 and 100000000),
  discount_percent smallint not null default 0 check (discount_percent between 0 and 90),
  final_price_cop int generated always as
    (((price_cop::bigint * (100 - discount_percent) + 50) / 100)::int) stored,
  active boolean not null default false,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_brand_idx on public.products (brand_id);
create index products_category_idx on public.products (category_id);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  path text not null check (char_length(path) <= 300),
  position int not null default 0
);
create index product_images_product_idx on public.product_images (product_id, position);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  size text not null default 'Única' check (char_length(size) between 1 and 20),
  color text not null default 'Único' check (char_length(color) between 1 and 40),
  color_hex text check (color_hex ~ '^#[0-9a-fA-F]{6}$'),
  stock int not null default 0 check (stock between 0 and 100000),
  active boolean not null default true,
  unique (product_id, size, color)
);

create trigger brands_touch before update on public.brands
  for each row execute function private.touch_updated_at();
create trigger products_touch before update on public.products
  for each row execute function private.touch_updated_at();

alter table public.brands enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;

grant select on public.brands, public.categories, public.products,
  public.product_images, public.product_variants to anon, authenticated;
grant insert, update, delete on public.brands, public.categories, public.products,
  public.product_images to authenticated;
-- El stock de una variante existente solo cambia por función (evita pisar ventas simultáneas).
grant insert, delete on public.product_variants to authenticated;
grant update (size, color, color_hex, active) on public.product_variants to authenticated;

create policy "ver marcas" on public.brands for select to anon, authenticated
  using (active or (select private.is_admin()));
create policy "ver categorias" on public.categories for select to anon, authenticated
  using (active or (select private.is_admin()));
create policy "ver productos" on public.products for select to anon, authenticated
  using ((select private.is_admin()) or (active
    and exists (select 1 from public.brands b where b.id = brand_id and b.active)
    and exists (select 1 from public.categories c where c.id = category_id and c.active)));
create policy "ver imagenes" on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id));
create policy "ver variantes" on public.product_variants for select to anon, authenticated
  using ((select private.is_admin()) or (active
    and exists (select 1 from public.products p where p.id = product_id)));

do $$
declare t text;
begin
  foreach t in array array['brands','categories','products','product_images','product_variants'] loop
    execute format('create policy "admin crea" on public.%I for insert to authenticated with check ((select private.is_admin()))', t);
    execute format('create policy "admin edita" on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    execute format('create policy "admin borra" on public.%I for delete to authenticated using ((select private.is_admin()))', t);
  end loop;
end $$;

-- Vista de catálogo para listados y búsqueda. Respeta RLS de quien consulta.
create view public.catalog with (security_invoker = true) as
select p.id, p.name, p.slug, p.price_cop, p.discount_percent, p.final_price_cop,
  p.featured, p.active, p.created_at,
  b.id as brand_id, b.name as brand_name, b.slug as brand_slug,
  c.name as category_name, c.slug as category_slug,
  (select i.path from public.product_images i where i.product_id = p.id order by i.position, i.id limit 1) as image_path,
  coalesce((select array_agg(distinct v.size) from public.product_variants v
            where v.product_id = p.id and v.active and v.stock > 0), '{}') as sizes,
  coalesce((select sum(v.stock) from public.product_variants v
            where v.product_id = p.id and v.active), 0)::int as stock,
  lower(extensions.unaccent(p.name || ' ' || b.name || ' ' || c.name || ' ' || p.description)) as search_text
from public.products p
join public.brands b on b.id = p.brand_id
join public.categories c on c.id = p.category_id;
grant select on public.catalog to anon, authenticated;

insert into public.categories (name, slug, position) values
  ('Camisetas','camisetas',1),('Jeans','jeans',2),('Sudaderas','sudaderas',3),
  ('Chaquetas','chaquetas',4),('Busos','busos',5),('Gorras','gorras',6),
  ('Relojes','relojes',7),('Perfumes','perfumes',8),('Zapatos','zapatos',9),
  ('Medias','medias',10),('Chanclas','chanclas',11);

-- ---------- Configuración ----------
create table public.store_settings (
  id boolean primary key default true check (id),
  whatsapp_number text not null default '' check (whatsapp_number ~ '^[0-9]{0,15}$'),
  contact_email text not null default '' check (char_length(contact_email) <= 200),
  shipping_fee_cop int check (shipping_fee_cop between 0 and 1000000),
  free_shipping_from_cop int check (free_shipping_from_cop > 0),
  legal_name text not null default '' check (char_length(legal_name) <= 150),
  tax_id text not null default '' check (char_length(tax_id) <= 30),
  address text not null default '' check (char_length(address) <= 200),
  updated_at timestamptz not null default now()
);
comment on column public.store_settings.shipping_fee_cop is 'NULL = el envío se confirma al aprobar el pedido';
insert into public.store_settings default values;
alter table public.store_settings enable row level security;
grant select on public.store_settings to anon, authenticated;
grant update on public.store_settings to authenticated;
create policy "ver configuracion" on public.store_settings for select to anon, authenticated using (true);
create policy "admin edita configuracion" on public.store_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create trigger settings_touch before update on public.store_settings
  for each row execute function private.touch_updated_at();

-- Destinos privados de los avisos al dueño (no visibles al público).
create table public.owner_contacts (
  id boolean primary key default true check (id),
  notify_email text not null default '' check (char_length(notify_email) <= 200),
  notify_whatsapp text not null default '' check (notify_whatsapp ~ '^[0-9]{0,15}$')
);
insert into public.owner_contacts default values;
alter table public.owner_contacts enable row level security;
grant select, update on public.owner_contacts to authenticated;
create policy "admin ve contactos" on public.owner_contacts for select to authenticated
  using ((select private.is_admin()));
create policy "admin edita contactos" on public.owner_contacts for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- ---------- Auditoría (qué, quién y cuándo; sin valores ni datos personales) ----------
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  entity text not null,
  entity_id text,
  created_at timestamptz not null default now()
);
alter table public.audit_log enable row level security;
grant select on public.audit_log to authenticated;
create policy "admin ve auditoria" on public.audit_log for select to authenticated
  using ((select private.is_admin()));

create function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  insert into public.audit_log (actor, action, entity, entity_id)
  values (auth.uid(), lower(tg_op), tg_table_name, coalesce(r ->> 'id', r ->> 'user_id'));
  return null;
end $$;
revoke all on function private.audit() from public;
do $$
declare t text;
begin
  foreach t in array array['brands','categories','products','store_settings','owner_contacts','user_roles'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;

-- ---------- Imágenes ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalogo', 'catalogo', true, 5242880, array['image/jpeg','image/png','image/webp','image/avif']);
create policy "admin lista imagenes" on storage.objects for select to authenticated
  using (bucket_id = 'catalogo' and (select private.is_admin()));
create policy "admin sube imagenes" on storage.objects for insert to authenticated
  with check (bucket_id = 'catalogo' and (select private.is_admin()));
create policy "admin borra imagenes" on storage.objects for delete to authenticated
  using (bucket_id = 'catalogo' and (select private.is_admin()));
