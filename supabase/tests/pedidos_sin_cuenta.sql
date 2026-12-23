-- Pedidos sin cuenta. Mismo formato que seguridad.sql: "PRUEBAS_OK" = éxito y no deja datos.
do $t$
declare ana uuid := gen_random_uuid(); b uuid; p uuid; v uuid; k uuid := gen_random_uuid(); o uuid; j jsonb; tot bigint; uno jsonb;
  envio jsonb := '{"name":"Ana Prueba","phone":"3001234567","email":" Ana@Prueba.test ","doc_type":"CC","doc_number":"1.020.304 050","department":"Antioquia","city":"Medellín","address":"Calle 1 # 2-3"}';
begin
  insert into auth.users (id,email,email_confirmed_at,raw_user_meta_data,aud,role) values (ana,'ana2@prueba.test',now(),'{}','authenticated','authenticated');
  insert into public.brands (name, slug) values ('Marca Test','marca-test') returning id into b;
  insert into public.products (brand_id, category_id, name, slug, price_cop, discount_percent, active)
    select b, id, 'C','camiseta-test',100000,20,true from public.categories limit 1 returning id into p;
  insert into public.product_variants (product_id,size,color,stock) values (p,'M','Negro',50) returning id into v;
  uno := jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',2));
  tot := 160000 + (select case when 160000 >= free_shipping_from_cop then 0 else coalesce(shipping_fee_cop,0) end from public.store_settings);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.headers', '{"cf-connecting-ip":"1.1.1.1"}', true);
  execute 'set local role anon';
  begin perform public.create_order(k,uno,envio,'t1',tot); raise exception 'FALLO: create_order anónimo'; exception when insufficient_privilege then null; end;
  begin perform private.place_order(ana,'x',false,k,uno,envio,'t1',tot); raise exception 'FALLO: función interna'; exception when insufficient_privilege then null; end;
  begin perform public.create_guest_order(k,uno,envio||'{"email":"malo"}','t1',tot); raise exception 'FALLO: correo malo';
  exception when raise_exception then if sqlerrm not like 'Escribe un correo%' then raise; end if; end;
  begin perform public.create_guest_order(k,uno,envio,'t1',1); raise exception 'FALLO: total manipulado';
  exception when raise_exception then if sqlerrm not like 'Los precios%' then raise; end if; end;
  begin perform public.create_guest_order(k,uno,envio||'{"doc_number":"12ab"}','t1',tot); raise exception 'FALLO: documento malo';
  exception when raise_exception then if sqlerrm not like 'Revisa el tipo%' then raise; end if; end;
  begin perform public.create_guest_order(k,uno,envio||'{"doc_type":""}','t1',tot); raise exception 'FALLO: documento sin tipo';
  exception when raise_exception then if sqlerrm not like 'Revisa el tipo%' then raise; end if; end;
  o := public.create_guest_order(k,uno,envio,'t1',tot);
  assert o = public.create_guest_order(k,uno,envio,'t1',tot), 'FALLO: duplicado';
  j := public.guest_order(o);
  assert j->>'customer_phone' = '••• 4567' and not j ? 'customer_email' and not j ? 'idempotency_key' and not j ? 'doc_type' and not j ? 'doc_number'
    and jsonb_array_length(j->'items') = 1 and jsonb_array_length(j->'events') = 1, 'FALLO: vista del enlace';
  assert public.guest_order(gen_random_uuid()) is null, 'FALLO: enlace inventado';
  begin perform count(*) from public.orders; raise exception 'FALLO: anónimo lee pedidos'; exception when insufficient_privilege then null; end;
  -- 3 por correo o celular, 5 por conexión y hora, 30 unidades por pedido
  perform public.create_guest_order(gen_random_uuid(),uno,envio,'t1',tot); perform public.create_guest_order(gen_random_uuid(),uno,envio,'t1',tot);
  begin perform public.create_guest_order(gen_random_uuid(),uno,envio||'{"email":"otro@prueba.test","phone":"+57 300 1234567"}','t1',tot); raise exception 'FALLO: límite por celular';
  exception when raise_exception then if sqlerrm not like 'Hay varios%' then raise; end if; end;
  perform public.create_guest_order(gen_random_uuid(),uno,envio||'{"email":"b@prueba.test","phone":"3010000001"}','t1',tot);
  perform public.create_guest_order(gen_random_uuid(),uno,envio||'{"email":"c@prueba.test","phone":"3010000002"}','t1',tot);
  begin perform public.create_guest_order(gen_random_uuid(),uno,envio||'{"email":"d@prueba.test","phone":"3010000003"}','t1',tot); raise exception 'FALLO: límite por conexión';
  exception when raise_exception then if sqlerrm not like 'Hay varios%' then raise; end if; end;
  perform set_config('request.headers', '{"cf-connecting-ip":"2.2.2.2"}', true);
  begin perform public.create_guest_order(gen_random_uuid(),jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',31)),envio||'{"email":"e@prueba.test","phone":"3010000004"}','t1',tot); raise exception 'FALLO: más de 30';
  exception when raise_exception then if sqlerrm not like 'Sin cuenta%' then raise; end if; end;
  perform public.cancel_guest_order(o);
  begin perform public.cancel_guest_order(o); raise exception 'FALLO: canceló dos veces';
  exception when raise_exception then if sqlerrm not like 'Este pedido%' then raise; end if; end;
  execute 'reset role';
  assert (select stock from public.product_variants where id=v) = 42, 'FALLO: stock';
  assert (select doc_type = 'CC' and doc_number = '1020304050' from public.orders where id=o), 'FALLO: documento guardado';
  -- Con cuenta: no ve pedidos sin cuenta, y el enlace no abre ni cancela pedidos con cuenta
  perform set_config('request.jwt.claims', json_build_object('sub',ana,'role','authenticated','aal','aal1')::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.orders) = 0, 'FALLO: cliente ve pedidos sin cuenta';
  o := public.create_order(gen_random_uuid(),uno,envio,'t1',tot);
  assert (select user_id = ana and not guest and customer_email='ana2@prueba.test' from public.orders where id=o), 'FALLO: pedido con cuenta';
  perform public.create_order(gen_random_uuid(),uno,envio - array['doc_type','doc_number'],'t1',tot); -- la tienda anterior no lo envía
  assert public.guest_order(o) is null, 'FALLO: enlace abre pedido con cuenta';
  begin perform public.cancel_guest_order(o); raise exception 'FALLO: cancela pedido con cuenta';
  exception when raise_exception then if sqlerrm like 'FALLO%' then raise; end if; end;
  raise exception 'PRUEBAS_OK';
end $t$;
