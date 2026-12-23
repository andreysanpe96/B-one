-- Fotos por color. Sin color = la foto sirve para todos los colores del producto.
alter table public.product_images add column color text check (char_length(color) between 1 and 40);

-- La foto que mejor representa un color: la suya, si no una general, si no la principal.
create function private.variant_image(p_product uuid, p_color text) returns text
language sql stable security definer set search_path = '' as $$
  select i.path from public.product_images i where i.product_id = p_product
  order by case when i.color = p_color then 0 when i.color is null then 1 else 2 end, i.position, i.id limit 1
$$;
revoke all on function private.variant_image(uuid, text) from public, anon, authenticated;

-- Cambia solo las líneas de fotos en las funciones existentes y falla si alguna no se encuentra.
do $m$
declare
  v_def text; v_new text; f record;
  v_first constant text := '(select i.path from public.product_images i where i.product_id = p.id order by i.position, i.id limit 1) as image';
begin
  for f in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('create_order', 'edit_order') loop
    v_def := pg_get_functiondef(f.oid);
    v_new := replace(v_def, v_first, 'private.variant_image(p.id, v.color) as image');
    if v_new = v_def then raise exception 'No se encontró la foto en %', f.proname; end if;
    execute v_new;
  end loop;

  -- save_product recibe p_data.image_colors = {ruta: color}. Si no llega, los colores de las fotos no cambian.
  v_def := pg_get_functiondef('public.save_product(uuid,jsonb,text[],jsonb,uuid[])'::regprocedure);
  v_new := replace(v_def, 'cardinality(p_images) > 12 then raise exception ''Puedes tener hasta 12 fotos', 'cardinality(p_images) > 24 then raise exception ''Puedes tener hasta 24 fotos');
  if v_new = v_def then raise exception 'No se encontró el límite de fotos'; end if;
  v_def := v_new;
  v_new := replace(v_def, '  return jsonb_build_object(''id'', v_id,', $x$  -- Color de cada foto; si el color ya no existe en el producto, la foto queda para todos.
  if jsonb_typeof(p_data -> 'image_colors') = 'object' then
    update public.product_images i set color = left(nullif(trim(p_data -> 'image_colors' ->> i.path), ''), 40) where i.product_id = v_id;
  end if;
  update public.product_images i set color = null where i.product_id = v_id and i.color is not null
    and not exists (select 1 from public.product_variants v where v.product_id = v_id and v.color = i.color);
  return jsonb_build_object('id', v_id,$x$);
  if v_new = v_def then raise exception 'No se encontró el final de save_product'; end if;
  execute v_new;
end $m$;
