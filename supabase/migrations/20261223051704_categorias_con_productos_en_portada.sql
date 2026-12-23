-- Categorías que muestran una fila con sus productos en la portada.
alter table public.categories add column home_products boolean not null default false;
