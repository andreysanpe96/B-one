-- Quien entra con Google no pasa por el formulario de registro: registra aquí su autorización.
create function public.accept_legal(p_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión para continuar.' using errcode = 'P0001'; end if;
  if coalesce(p_version, '') !~ '^[0-9-]{4,20}$' then raise exception 'Solicitud inválida.' using errcode = 'P0001'; end if;
  insert into public.consents (user_id, document, version)
  values (auth.uid(), 'privacidad', p_version), (auth.uid(), 'terminos', p_version)
  on conflict (user_id, document, version) do nothing;
end $$;
revoke all on function public.accept_legal(text) from public, anon;
grant execute on function public.accept_legal(text) to authenticated;
