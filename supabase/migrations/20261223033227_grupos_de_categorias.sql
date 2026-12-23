-- Grupo de cada categoría en el menú superior. NULL = aparece suelta, sin grupo.
alter table public.categories add column section text
  check (section in ('superiores', 'inferiores', 'deportiva', 'calzado', 'accesorios'));
update public.categories set section = case
  when slug in ('camisetas', 'chaquetas', 'busos') then 'superiores'
  when slug = 'jeans' then 'inferiores'
  when slug = 'sudaderas' then 'deportiva'
  when slug in ('zapatos', 'chanclas') then 'calzado'
  when accessory then 'accesorios' end;
