-- Pago acordado por fuera: marca independiente del estado del pedido. NULL = pendiente de pago.
alter table public.orders add column paid_at timestamptz;

create function public.set_order_paid(p_order uuid, p_paid boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if not private.is_admin() then raise exception 'No autorizado.' using errcode = '42501'; end if;
  if p_paid is null then raise exception 'Solicitud inválida.' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Pedido no encontrado.' using errcode = 'P0001'; end if;
  if p_paid = (o.paid_at is not null) then return; end if;
  -- Antes de aprobar, el total puede cambiar por el envío.
  if p_paid and o.status not in ('aprobado','preparando','enviado','entregado') then
    raise exception 'Solo puedes marcar como pagado un pedido aprobado.' using errcode = 'P0001'; end if;
  update public.orders set paid_at = case when p_paid then now() end where id = p_order;
  insert into public.audit_log (actor, action, entity, entity_id)
  values (auth.uid(), case when p_paid then 'pago:confirmado' else 'pago:pendiente' end, 'orders', p_order::text);
end $$;
revoke all on function public.set_order_paid(uuid, boolean) from public, anon;
grant execute on function public.set_order_paid(uuid, boolean) to authenticated;
