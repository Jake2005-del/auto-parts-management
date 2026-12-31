-- Increment 11: Preserve received status when cancelling remaining quantities.

update public.purchases pr
set status = case
      when totals.received_quantity = 0 then 'cancelled'
      when totals.received_quantity >= totals.ordered_quantity then 'received'
      else 'partially_received'
    end,
    updated_at = timezone('utc', now())
from (
  select
    pi.purchase_id,
    coalesce(sum(pi.quantity), 0) as ordered_quantity,
    coalesce(sum(pi.received_quantity), 0) as received_quantity
  from public.purchase_items pi
  group by pi.purchase_id
) totals
where pr.id = totals.purchase_id
  and pr.status = 'cancelled';

create or replace function public.cancel_purchase(p_purchase_id bigint)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_purchase_status text;
  v_total_quantity integer;
  v_total_received integer;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role <> 'owner_manager' then
    raise exception 'Not authorized to cancel purchases' using errcode = '42501';
  end if;

  select pr.status into v_purchase_status
  from public.purchases pr
  where pr.id = p_purchase_id
  for update;

  if not found then
    raise exception 'Purchase not found' using errcode = 'P0002';
  end if;
  if v_purchase_status not in ('draft', 'ordered', 'partially_received') then
    raise exception 'Purchase cannot be cancelled' using errcode = '22023';
  end if;

  update public.purchase_items
  set cancelled_quantity = quantity - received_quantity
  where purchase_id = p_purchase_id;

  select coalesce(sum(pi.quantity), 0),
         coalesce(sum(pi.received_quantity), 0)
  into v_total_quantity, v_total_received
  from public.purchase_items pi
  where pi.purchase_id = p_purchase_id;

  update public.purchases
  set status = case
        when v_total_received = 0 then 'cancelled'
        when v_total_received >= v_total_quantity then 'received'
        else 'partially_received'
      end,
      updated_at = timezone('utc', now())
  where id = p_purchase_id;

  return p_purchase_id;
end;
$$;

revoke all on function public.cancel_purchase(bigint) from public, anon;
grant execute on function public.cancel_purchase(bigint) to authenticated;
