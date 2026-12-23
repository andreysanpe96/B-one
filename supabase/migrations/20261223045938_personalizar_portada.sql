-- Portada personalizable: fondos (arriba, pasos y pie) y categorías que se muestran.
alter table public.store_settings add column home jsonb not null default '{}'
  check (jsonb_typeof(home) = 'object' and char_length(home::text) <= 2000);
alter table public.categories add column on_home boolean not null default true;
