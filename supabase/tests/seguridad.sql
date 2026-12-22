-- Pruebas de seguridad. Ejecuta todo el archivo en el SQL Editor de Supabase.
-- Termina SIEMPRE con una excepción para deshacer los datos de prueba:
--   "PRUEBAS_OK" = éxito. Cualquier otro mensaje = fallo.
do $t$
declare
  ana uuid := gen_random_uuid(); beto uuid := gen_random_uuid(); jefe uuid := gen_random_uuid();
  b uuid; p uuid; v uuid; w uuid; wm uuid; wl uuid; k uuid := gen_random_uuid(); o uuid; o2 uuid; n int; ts text; nn text;
  envio jsonb := '{"name":"Ana Prueba","phone":"3001234567","department":"Antioquia","city":"Medellín","address":"Calle 1 # 2-3"}';
begin
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, aud, role) values
    (ana,'ana@prueba.test',now(),'{"full_name":"Ana","consent_version":"t1"}','authenticated','authenticated'),
    (beto,'beto@prueba.test',now(),'{}','authenticated','authenticated'),
    (jefe,'jefe@prueba.test',now(),'{}','authenticated','authenticated');
  assert (select count(*) from public.consents where user_id = ana) = 2, 'consentimiento no registrado';
  insert into public.user_roles values (jefe,'admin');

  -- Admin sin segundo factor: no escribe
  perform set_config('request.jwt.claims', json_build_object('sub',jefe,'role','authenticated','aal','aal1')::text, true);
  execute 'set local role authenticated';
  begin insert into public.brands (name, slug) values ('X','x-test'); raise exception 'FALLO: admin sin MFA creó marca';
  exception when insufficient_privilege then null; end;

  -- Admin con segundo factor: sí, pero el stock solo cambia por función
  perform set_config('request.jwt.claims', json_build_object('sub',jefe,'role','authenticated','aal','aal2')::text, true);
  insert into public.brands (name, slug) values ('Marca Test','marca-test') returning id into b;
  insert into public.products (brand_id, category_id, name, slug, price_cop, discount_percent, active)
    select b, id, 'Camiseta Test','camiseta-test',100000,20,true from public.categories limit 1 returning id into p;
  insert into public.product_variants (product_id,size,color,stock) values (p,'M','Negro',3) returning id into v;
  begin update public.product_variants set stock = 99 where id = v; raise exception 'FALLO: stock editable directo';
  exception when insufficient_privilege then null; end;

  -- Cliente: no cambia precios, no se hace admin, no inserta pedidos directos
  perform set_config('request.jwt.claims', json_build_object('sub',ana,'role','authenticated','aal','aal2')::text, true);
  update public.products set price_cop = 100 where id = p; get diagnostics n = row_count;
  assert n = 0, 'FALLO: cliente cambió precio';
  begin insert into public.user_roles values (ana,'admin'); raise exception 'FALLO: escalada a admin';
  exception when insufficient_privilege then null; end;
  begin insert into public.orders (user_id,idempotency_key,subtotal_cop,total_cop,customer_name,customer_email,customer_phone,department,city,address,terms_version)
    values (ana,k,1,1,'a','a','a','a','a','a','a'); raise exception 'FALLO: inserción directa de pedido';
  exception when insufficient_privilege then null; end;
  begin perform public.create_order(k, jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',2)), envio, 't1', 1);
    raise exception 'FALLO: aceptó total manipulado';
  exception when raise_exception then if sqlerrm not like 'Los precios%' then raise; end if; end;
  begin perform public.create_order(k, jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',-2)), envio, 't1', 1);
    raise exception 'FALLO: cantidad negativa';
  exception when raise_exception then if sqlerrm not like 'Puedes pedir%' then raise; end if; end;

  -- Pedido válido (2 x 80.000), sin duplicados ni sobreventa
  n := (select coalesce(shipping_fee_cop,0) from public.store_settings);
  o := public.create_order(k, jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',2)), envio, 't1', 160000 + n);
  o2 := public.create_order(k, jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',2)), envio, 't1', 160000 + n);
  assert o = o2, 'FALLO: pedido duplicado';
  assert (select discount_cop = 40000 and subtotal_cop = 200000 from public.orders where id = o), 'FALLO: cálculo';
  assert (select stock from public.product_variants where id = v) = 1, 'FALLO: stock';
  begin perform public.create_order(gen_random_uuid(), jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',2)), envio, 't1', 160000 + n);
    raise exception 'FALLO: sobreventa';
  exception when raise_exception then if sqlerrm not like 'Solo quedan%' then raise; end if; end;
  begin perform public.update_order_status(o,'aprobado','',0); raise exception 'FALLO: cliente aprobó';
  exception when insufficient_privilege then null; end;
  begin perform public.set_order_paid(o, true); raise exception 'FALLO: cliente marcó pago';
  exception when insufficient_privilege then null; end;
  begin perform public.claim_notifications(5); raise exception 'FALLO: cliente leyó avisos';
  exception when insufficient_privilege then null; end;

  -- Otro cliente: no ve ni cancela pedidos ajenos
  perform set_config('request.jwt.claims', json_build_object('sub',beto,'role','authenticated','aal','aal1')::text, true);
  assert (select count(*) from public.orders) = 0 and (select count(*) from public.order_items) = 0
    and (select count(*) from public.order_events) = 0 and (select count(*) from public.owner_contacts) = 0
    and (select count(*) from public.profiles) = 1, 'FALLO: ve datos ajenos';
  begin perform public.cancel_my_order(o); raise exception 'FALLO: canceló pedido ajeno';
  exception when raise_exception then if sqlerrm like 'FALLO%' then raise; end if; end;

  -- Estados: sin saltos; cancelar repone stock
  perform set_config('request.jwt.claims', json_build_object('sub',jefe,'role','authenticated','aal','aal2')::text, true);
  begin perform public.update_order_status(o,'enviado'); raise exception 'FALLO: salto de estado';
  exception when raise_exception then if sqlerrm not like 'No se puede%' then raise; end if; end;
  begin perform public.set_order_paid(o, true); raise exception 'FALLO: pago antes de aprobar';
  exception when raise_exception then if sqlerrm not like 'Solo puedes marcar%' then raise; end if; end;
  perform public.update_order_status(o,'aprobado','ok',12000);
  perform public.set_order_paid(o, true);
  assert (select paid_at is not null and status = 'aprobado' from public.orders where id = o), 'FALLO: marcar pago';
  perform public.set_order_paid(o, false);
  assert (select paid_at is null from public.orders where id = o), 'FALLO: quitar pago';
  perform public.update_order_status(o,'cancelado');
  assert (select stock from public.product_variants where id = v) = 3, 'FALLO: no repuso stock';

  -- Al por mayor: 70.000 desde 6 unidades, sumando tallas
  insert into public.products (brand_id, category_id, name, slug, price_cop, discount_percent, active, wholesale_price_cop, wholesale_min)
    select b, id, 'Mayor Test','mayor-test',100000,20,true,70000,6 from public.categories limit 1 returning id into w;
  insert into public.product_variants (product_id,size,color,stock) values (w,'M','Negro',50) returning id into wm;
  insert into public.product_variants (product_id,size,color,stock) values (w,'L','Negro',50) returning id into wl;
  begin update public.products set wholesale_min = null where id = w; raise exception 'FALLO: precio al por mayor sin mínimo';
  exception when check_violation then null; end;
  begin update public.products set wholesale_price_cop = 100000 where id = w; raise exception 'FALLO: al por mayor no es menor';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub',ana,'role','authenticated','aal','aal2')::text, true);
  o := public.create_order(gen_random_uuid(), jsonb_build_array(jsonb_build_object('variant_id',wm,'quantity',5)), envio, 't1',
    400000 + (select coalesce(case when 400000 >= free_shipping_from_cop then 0 else shipping_fee_cop end, 0) from public.store_settings));
  assert (select unit_price_cop = 80000 and not wholesale from public.order_items where order_id = o), 'FALLO: aplicó por mayor antes del mínimo';
  o := public.create_order(gen_random_uuid(), jsonb_build_array(jsonb_build_object('variant_id',wm,'quantity',3),
    jsonb_build_object('variant_id',wl,'quantity',12)), envio, 't1', 1050000 + (select coalesce(case when 1050000 >= free_shipping_from_cop then 0 else shipping_fee_cop end, 0) from public.store_settings));
  assert (select bool_and(unit_price_cop = 70000 and wholesale) and count(*) = 2 from public.order_items where order_id = o), 'FALLO: por mayor sumando tallas';
  assert (select subtotal_cop = 1500000 and discount_cop = 450000 from public.orders where id = o), 'FALLO: cálculo por mayor';
  begin perform public.create_order(gen_random_uuid(), jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',11)), envio, 't1', 1);
    raise exception 'FALLO: más de 10 sin precio al por mayor';
  exception when raise_exception then if sqlerrm not like 'Puedes pedir%' then raise; end if; end;

  -- Visitante anónimo: ve catálogo, no pedidos
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  assert (select count(*) from public.catalog where slug = 'camiseta-test') = 1, 'FALLO: catálogo público';
  begin perform count(*) from public.orders; raise exception 'FALLO: anónimo lee pedidos';
  exception when insufficient_privilege then null; end;

  -- Firma del webhook
  execute 'reset role';
  ts := floor(extract(epoch from now()))::bigint::text; nn := gen_random_uuid()::text;
  assert public.verify_webhook(ts,nn,private.sign(ts||'.'||nn)), 'FALLO: firma válida rechazada';
  assert not public.verify_webhook(ts,nn,repeat('a',64)), 'FALLO: firma falsa aceptada';
  ts := (ts::bigint-600)::text;
  assert not public.verify_webhook(ts,nn,private.sign(ts||'.'||nn)), 'FALLO: firma vencida aceptada';
  raise exception 'PRUEBAS_OK';
end $t$;
