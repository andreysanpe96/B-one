-- Código de barras por talla y color. Es único en toda la tienda.
alter table public.product_variants add column barcode text check (barcode ~ '^[0-9A-Za-z._/+-]{4,48}$');
create unique index product_variants_barcode_key on public.product_variants (barcode);

-- Sin espacios. Un UPC de 12 dígitos y el mismo leído como EAN de 13 (con un 0 delante) quedan iguales.
create function private.clean_barcode(p text) returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(regexp_replace(p, '\s', '', 'g'), '^0(\d{12})$', '\1'), '')
$$;

create function public.set_barcode(p_variant uuid, p_barcode text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_code text := private.clean_barcode(p_barcode); v_owner text;
begin
  if not private.is_admin() then raise exception 'No autorizado.' using errcode = '42501'; end if;
  if v_code is null or v_code !~ '^[0-9A-Za-z._/+-]{4,48}$' then raise exception 'Ese código de barras no es válido.' using errcode = 'P0001'; end if;
  select p.name || ' ' || v.size || ' ' || v.color into v_owner from public.product_variants v join public.products p on p.id = v.product_id
    where v.barcode = v_code and v.id <> p_variant;
  if found then raise exception 'Ese código ya es de %.', v_owner using errcode = 'P0001'; end if;
  update public.product_variants set barcode = v_code where id = p_variant;
  if not found then raise exception 'Esa talla ya no existe.' using errcode = 'P0001'; end if;
end $$;

-- Suma al stock lo que llegó: todo o nada. "expected" evita sumar dos veces si se repite la solicitud.
create function public.receive_stock(p_items jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare r record; v_total int := 0;
begin
  if not private.is_admin() then raise exception 'No autorizado.' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 500 then
    raise exception 'No hay nada para sumar.' using errcode = 'P0001'; end if;
  for r in select * from jsonb_to_recordset(p_items) as x(id uuid, expected int, add int) order by x.id loop
    if r.add is null or r.add not between 1 and 999 then raise exception 'Cantidad inválida.' using errcode = 'P0001'; end if;
    update public.product_variants set stock = stock + r.add where id = r.id and stock = r.expected;
    if not found then raise exception 'El stock cambió mientras escaneabas. No se sumó nada: revisa las cantidades actuales y guarda de nuevo.' using errcode = 'P0001'; end if;
    insert into public.audit_log (actor, action, entity, entity_id) values (auth.uid(), 'stock', 'product_variants', r.id::text);
    v_total := v_total + r.add;
  end loop;
  return v_total;
end $$;
revoke all on function public.set_barcode(uuid, text) from public, anon;
revoke all on function public.receive_stock(jsonb) from public, anon;
grant execute on function public.set_barcode(uuid, text) to authenticated;
grant execute on function public.receive_stock(jsonb) to authenticated;

-- save_product guarda también el código. Cambia solo las líneas necesarias y falla si alguna no se encuentra.
do $m$
declare v text := pg_get_functiondef('public.save_product(uuid,jsonb,text[],jsonb,uuid[])'::regprocedure); n text; r record;
begin
  for r in select * from (values
    ('color_ref text, stock int, expected int)', 'color_ref text, barcode text, stock int, expected int)'),
    ('(product_id, size, color, color_hex, color_ref, stock)', '(product_id, size, color, color_hex, color_ref, barcode, stock)'),
    ('nullif(trim(r.color_ref), ''''), r.stock)', 'nullif(trim(r.color_ref), ''''), private.clean_barcode(r.barcode), r.stock)'),
    -- Si no llega (página abierta antes del cambio), se conserva; vacío lo borra.
    ('else nullif(trim(r.color_ref), '''') end where', 'else nullif(trim(r.color_ref), '''') end, barcode = case when r.barcode is null then barcode else private.clean_barcode(r.barcode) end where'),
    (E'  begin\n    for r in select * from jsonb_to_recordset(p_variants)', $x$  if exists (select 1 from jsonb_to_recordset(p_variants) as x(barcode text) where private.clean_barcode(x.barcode) !~ '^[0-9A-Za-z._/+-]{4,48}$') then
    raise exception 'Hay un código de barras inválido.' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_to_recordset(p_variants) as x(barcode text) where private.clean_barcode(x.barcode) is not null group by private.clean_barcode(x.barcode) having count(*) > 1) then
    raise exception 'Hay un código de barras repetido.' using errcode = 'P0001'; end if;
  for r in select p.name, x.barcode from jsonb_to_recordset(p_variants) as x(barcode text) join public.product_variants v on v.barcode = private.clean_barcode(x.barcode)
    join public.products p on p.id = v.product_id where v.product_id <> v_id limit 1 loop
    raise exception 'El código de barras % ya es de %.', r.barcode, r.name using errcode = 'P0001';
  end loop;
  -- Suelta primero los que cambian, para poder intercambiarlos entre tallas.
  update public.product_variants v set barcode = null from jsonb_to_recordset(p_variants) as x(id uuid, barcode text)
    where v.id = x.id and v.product_id = v_id and x.barcode is not null and v.barcode is distinct from private.clean_barcode(x.barcode);
  begin
    for r in select * from jsonb_to_recordset(p_variants)$x$)) x(a, b) loop
    n := replace(v, r.a, r.b);
    if n = v then raise exception 'No se encontró: %', r.a; end if;
    v := n;
  end loop;
  execute v;
end $m$;
