-- Guardar productos y editar pedidos. Mismo formato que seguridad.sql: "PRUEBAS_OK" = éxito y no deja datos.
do $t$
declare ana uuid := gen_random_uuid(); jefe uuid := gen_random_uuid(); b uuid; c uuid; p uuid; o uuid; r jsonb; v1 uuid; v2 uuid; fee int; dat jsonb;
  f1 text := 'productos/' || gen_random_uuid() || '.webp'; f2 text := 'productos/' || gen_random_uuid() || '.webp';
  envio jsonb := '{"name":"Ana Prueba","phone":"3001234567","department":"Meta","city":"Acacías","address":"Calle 1 # 2"}';
begin
  insert into auth.users (id,email,email_confirmed_at,raw_user_meta_data,aud,role) values
    (ana,'ana@prueba.test',now(),'{}','authenticated','authenticated'),(jefe,'jefe@prueba.test',now(),'{}','authenticated','authenticated');
  insert into public.user_roles values (jefe,'admin');
  insert into public.brands (name,slug) values ('T','t-t-t') returning id into b; select id into c from public.categories limit 1;
  dat := jsonb_build_object('name','P','slug','p-p-p','reference','R1','brand_id',b,'category_id',c,'gender','mujer','price_cop',100000,
    'discount_percent',10,'active',true,'wholesale_price_cop',70000,'wholesale_min',5);
  perform set_config('request.jwt.claims', json_build_object('sub',ana,'role','authenticated','aal','aal2')::text, true);
  execute 'set local role authenticated';
  begin perform public.save_product(null,dat,array[f1],'[]'); raise exception 'FALLO: cliente guardó'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub',jefe,'role','authenticated','aal','aal2')::text, true);
  begin perform public.save_product(null,dat-'reference',array[f1],'[{"size":"M","color":"Negro","stock":5}]'); raise exception 'FALLO: sin referencia';
  exception when raise_exception then if sqlerrm not like 'Falta la ref%' then raise; end if; end;
  begin perform public.save_product(null,dat,array[f1],'[]'); raise exception 'FALLO: sin tallas';
  exception when raise_exception then if sqlerrm not like 'Agrega al menos una talla%' then raise; end if; end;
  assert (select count(*) from public.products where brand_id=b)=0, 'FALLO: quedó un producto a medias';
  r := public.save_product(null,dat,array[f1,f2],'[{"size":"M","color":"Negro","stock":5},{"size":"L","color":"Rojo","stock":5}]'); p := (r->>'id')::uuid;
  begin perform public.save_product(null,dat||'{"slug":"q-q","reference":"r1"}',array[f1],'[{"size":"M","color":"Negro","stock":5}]'); raise exception 'FALLO: referencia repetida';
  exception when raise_exception then if sqlerrm not like 'Ya hay un producto%' then raise; end if; end;
  -- Referencia por color: arma la final, se busca, no se repite y se conserva si no llega.
  perform public.save_product(p,dat,array[f1,f2],(select jsonb_agg(jsonb_build_object('id',v.id,'size',v.size,'color',v.color,'stock',v.stock,'expected',v.stock,'color_ref',upper(left(v.color,3)))) from public.product_variants v where v.product_id=p));
  assert (select search_text like '%r1-neg%' from public.catalog x where x.id=p), 'FALLO: buscar referencia final';
  begin perform public.save_product(p,dat,array[f1,f2],(select jsonb_agg(jsonb_build_object('id',v.id,'size',v.size,'color',v.color,'stock',v.stock,'expected',v.stock,'color_ref','X')) from public.product_variants v where v.product_id=p)); raise exception 'FALLO: referencia de color repetida';
  exception when raise_exception then if sqlerrm not like 'Hay una referencia de color%' then raise; end if; end;
  perform public.save_product(p,dat,array[f1,f2],(select jsonb_agg(jsonb_build_object('id',v.id,'size',v.size,'color',v.color,'stock',v.stock,'expected',v.stock)) from public.product_variants v where v.product_id=p));
  assert (select count(*) from public.product_variants where product_id=p and color_ref in ('NEG','ROJ'))=2, 'FALLO: se perdió la referencia de color';
  -- Fotos por color: se guardan, se eligen por color, y un color inexistente queda como general.
  perform public.save_product(p,dat||jsonb_build_object('image_colors',jsonb_build_object(f1,'Rojo',f2,'Verde')),array[f1,f2],'[]');
  assert (select color from public.product_images where product_id=p and path=f1)='Rojo', 'FALLO: color de la foto';
  assert (select color is null from public.product_images where product_id=p and path=f2), 'FALLO: foto con color inexistente';
  perform public.save_product(p,dat,array[f1,f2],'[]');
  assert (select color from public.product_images where product_id=p and path=f1)='Rojo', 'FALLO: se perdió el color';
  select id into v1 from public.product_variants where product_id=p and size='M'; select id into v2 from public.product_variants where product_id=p and size='L';
  begin perform public.save_product(p,dat,array[f2],jsonb_build_array(jsonb_build_object('id',v1,'size','M','color','Negro','stock',9,'expected',4))); raise exception 'FALLO: pisó una venta';
  exception when raise_exception then if sqlerrm not like 'El stock de%' then raise; end if; end;

  select case when free_shipping_from_cop <= 90000 then 0 else coalesce(shipping_fee_cop,0) end into fee from public.store_settings;
  perform set_config('request.jwt.claims', json_build_object('sub',ana,'role','authenticated','aal','aal1')::text, true);
  o := public.create_order(gen_random_uuid(), jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',1)), envio,'t1',90000+fee);
  assert (select image_path from public.order_items where order_id=o)=f2, 'FALLO: foto del pedido';
  assert (select reference from public.order_items where order_id=o)='R1-NEG', 'FALLO: referencia final del pedido';
  begin perform public.edit_order(o,'[]',envio); raise exception 'FALLO: cliente editó'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub',jefe,'role','authenticated','aal','aal2')::text, true);
  begin perform public.edit_order(o,jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',50)),envio); raise exception 'FALLO: sobreventa';
  exception when raise_exception then if sqlerrm not like 'Solo quedan%' then raise; end if; end;
  -- 3 + 2 = 5 unidades: precio al por mayor
  perform public.edit_order(o,jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',3),jsonb_build_object('variant_id',v2,'quantity',2)),envio);
  assert (select subtotal_cop=500000 and discount_cop=150000 from public.orders where id=o), 'FALLO: cálculo';
  assert (select stock from public.product_variants where id=v1)=2 and (select stock from public.product_variants where id=v2)=3, 'FALLO: stock';
  perform public.edit_order(o,jsonb_build_array(jsonb_build_object('variant_id',v2,'quantity',1)),envio);
  assert (select stock from public.product_variants where id=v1)=5 and (select stock from public.product_variants where id=v2)=4, 'FALLO: no devolvió stock';
  perform public.update_order_status(o,'aprobado','',0);
  begin perform public.edit_order(o,jsonb_build_array(jsonb_build_object('variant_id',v2,'quantity',1)),envio); raise exception 'FALLO: editó un pedido aprobado';
  exception when raise_exception then if sqlerrm not like 'Solo puedes editar%' then raise; end if; end;
  raise exception 'PRUEBAS_OK';
end $t$;
