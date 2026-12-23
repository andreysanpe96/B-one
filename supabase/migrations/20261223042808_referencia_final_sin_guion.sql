-- La referencia final va sin guion: 00001 + NEG = 00001NEG.
do $m$
declare v_def text; v_new text; f record;
begin
  for f in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('create_order', 'edit_order') loop
    v_def := pg_get_functiondef(f.oid);
    v_new := replace(v_def, 'concat_ws(''-'', p.reference, v.color_ref)', 'concat(p.reference, v.color_ref)');
    if v_new = v_def then raise exception 'No se encontró la referencia en %', f.proname; end if;
    execute v_new;
  end loop;
  v_def := pg_get_viewdef('public.catalog'::regclass);
  v_new := replace(v_def, 'concat_ws(''-''::text, p.reference, v.color_ref)', 'concat(p.reference, v.color_ref)');
  if v_new = v_def then raise exception 'No se encontró la referencia en catalog'; end if;
  execute 'create or replace view public.catalog with (security_invoker = true) as ' || v_new;
end $m$;
