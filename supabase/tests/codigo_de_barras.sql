-- Código de barras y entrada de inventario. Mismo formato que seguridad.sql: "PRUEBAS_OK" = éxito y no deja datos.
do $t$
declare ana uuid := gen_random_uuid(); jefe uuid := gen_random_uuid(); b uuid; c uuid; p uuid; r jsonb; v1 uuid; v2 uuid; dat jsonb; vs jsonb;
  f1 text := 'productos/' || gen_random_uuid() || '.webp'; f2 text := 'productos/' || gen_random_uuid() || '.webp';
begin
  insert into auth.users (id,email,email_confirmed_at,raw_user_meta_data,aud,role) values
    (ana,'ana@prueba.test',now(),'{}','authenticated','authenticated'),(jefe,'jefe@prueba.test',now(),'{}','authenticated','authenticated');
  insert into public.user_roles values (jefe,'admin');
  insert into public.brands (name,slug) values ('T','t-t-t') returning id into b; select id into c from public.categories limit 1;
  dat := jsonb_build_object('name','P','slug','p-p-p','reference','R1','brand_id',b,'category_id',c,'gender','mujer','price_cop',100000,'active',true);
  perform set_config('request.jwt.claims', json_build_object('sub',jefe,'role','authenticated','aal','aal2')::text, true);
  execute 'set local role authenticated';
  r := public.save_product(null,dat,array[f1],'[{"size":"M","color":"Negro","barcode":"0123456789012","stock":5},{"size":"L","color":"Negro","barcode":"7701234567897","stock":1}]'); p := (r->>'id')::uuid;
  select id into v1 from public.product_variants where product_id=p and size='M'; select id into v2 from public.product_variants where product_id=p and size='L';
  assert (select barcode from public.product_variants where id=v1)='123456789012', 'FALLO: normalizar';
  vs := jsonb_build_array(jsonb_build_object('id',v1,'size','M','color','Negro','stock',5,'expected',5,'barcode','7701234567897'),
    jsonb_build_object('id',v2,'size','L','color','Negro','stock',1,'expected',1,'barcode','123456789012'));
  perform public.save_product(p,dat,array[f1],vs);
  assert (select barcode from public.product_variants where id=v1)='7701234567897', 'FALLO: intercambio';
  perform public.save_product(p,dat,array[f1],jsonb_build_array((vs->0)-'barcode',(vs->1)-'barcode'));
  assert (select barcode from public.product_variants where id=v1)='7701234567897', 'FALLO: no se conservó';
  begin perform public.save_product(p,dat,array[f1],jsonb_build_array(vs->0,(vs->1)||'{"barcode":"7701234567897"}')); raise exception 'FALLO: repetido';
  exception when raise_exception then if sqlerrm not like 'Hay un código%' then raise; end if; end;
  begin perform public.save_product(null,dat||'{"slug":"q-q-q","reference":"R2"}',array[f2],'[{"size":"M","color":"Rojo","barcode":"7701234567897","stock":5}]'); raise exception 'FALLO: de otro producto';
  exception when raise_exception then if sqlerrm not like 'El código de barras%' then raise; end if; end;
  begin perform public.set_barcode(v2,'7701234567897'); raise exception 'FALLO: asignar repetido';
  exception when raise_exception then if sqlerrm not like 'Ese código ya es de P M%' then raise; end if; end;
  perform public.set_barcode(v2,' 990011 ');
  assert public.receive_stock(jsonb_build_array(jsonb_build_object('id',v1,'expected',5,'add',3),jsonb_build_object('id',v2,'expected',1,'add',2)))=5, 'FALLO: total';
  begin perform public.receive_stock(jsonb_build_array(jsonb_build_object('id',v2,'expected',3,'add',1),jsonb_build_object('id',v1,'expected',5,'add',3))); raise exception 'FALLO: sumó dos veces';
  exception when raise_exception then if sqlerrm not like 'El stock cambió%' then raise; end if; end;
  assert (select array_agg(stock order by size) from public.product_variants where product_id=p)=array[3,8], 'FALLO: stock';
  perform set_config('request.jwt.claims', json_build_object('sub',ana,'role','authenticated','aal','aal2')::text, true);
  begin perform public.set_barcode(v1,'1234567'); raise exception 'FALLO: cliente cambió código'; exception when insufficient_privilege then null; end;
  begin perform public.receive_stock(jsonb_build_array(jsonb_build_object('id',v1,'expected',8,'add',1))); raise exception 'FALLO: cliente sumó stock'; exception when insufficient_privilege then null; end;
  raise exception 'PRUEBAS_OK';
end $t$;
