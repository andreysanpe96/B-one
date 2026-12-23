-- Direcciones y documento en el perfil. Mismo formato que seguridad.sql: "PRUEBAS_OK" = éxito y no deja datos.
do $t$
declare ana uuid := gen_random_uuid(); leo uuid := gen_random_uuid(); d uuid; n int;
begin
  insert into auth.users (id,email,email_confirmed_at,raw_user_meta_data,aud,role) values
    (ana,'ana3@prueba.test',now(),'{"full_name":"Ana","phone":"300 1234567","doc_type":"CC","doc_number":"1020304050","consent_version":"t1"}','authenticated','authenticated'),
    (leo,'leo3@prueba.test',now(),'{"full_name":"Leo","phone":"x","doc_type":"CC","doc_number":"abc"}','authenticated','authenticated');
  assert (select phone='300 1234567' and doc_type='CC' and doc_number='1020304050' from public.profiles where id=ana), 'FALLO: perfil del registro';
  assert (select phone='' and doc_type='' and doc_number='' from public.profiles where id=leo), 'FALLO: datos malos impiden o ensucian el registro';
  assert (select not raw_user_meta_data ? 'doc_number' and raw_user_meta_data ? 'full_name' from auth.users where id=ana), 'FALLO: documento en la sesión';
  assert (select count(*) from public.consents where user_id=ana) = 2, 'FALLO: autorización';
  perform set_config('request.jwt.claims', json_build_object('sub',ana,'role','authenticated','aal','aal1')::text, true);
  execute 'set local role authenticated';
  insert into public.addresses (label,department,city,address) values ('Casa','Antioquia','Medellín','Calle 1 # 2-3') returning id into d;
  update public.profiles set doc_type='NIT', doc_number='900123456-7' where id=ana;
  begin update public.profiles set doc_number='abc' where id=ana; raise exception 'FALLO: documento malo en el perfil'; exception when check_violation then null; end;
  begin insert into public.addresses (user_id,department,city,address) values (leo,'Antioquia','Medellín','Calle 1 # 2-3'); raise exception 'FALLO: dirección a nombre de otro'; exception when insufficient_privilege then null; end;
  for i in 1..9 loop insert into public.addresses (department,city,address) values ('Antioquia','Medellín','Calle 9 # 9-9'); end loop;
  begin insert into public.addresses (department,city,address) values ('Antioquia','Medellín','Calle 9 # 9-9'); raise exception 'FALLO: más de 10';
  exception when raise_exception then if sqlerrm not like 'Puedes guardar%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub',leo,'role','authenticated','aal','aal1')::text, true);
  assert (select count(*) from public.addresses) = 0, 'FALLO: ve direcciones ajenas';
  update public.addresses set city='X1' where id=d; get diagnostics n = row_count; assert n = 0, 'FALLO: edita dirección ajena';
  delete from public.addresses where id=d; get diagnostics n = row_count; assert n = 0, 'FALLO: borra dirección ajena';
  execute 'set local role anon';
  begin perform count(*) from public.addresses; raise exception 'FALLO: anónimo lee direcciones'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  raise exception 'PRUEBAS_OK';
end $t$;
