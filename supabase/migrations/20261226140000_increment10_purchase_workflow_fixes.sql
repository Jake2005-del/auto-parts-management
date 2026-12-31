-- Increment 10: Purchase workflow fixes
-- Adds Draft/Ordered transitions and explicit cancellation quantities.

alter table public.purchase_items
  add column if not exists cancelled_quantity integer;

update public.purchase_items
set cancelled_quantity = 0
where cancelled_quantity is null;

alter table public.purchase_items
  alter column cancelled_quantity set default 0,
  alter column cancelled_quantity set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'purchase_items_cancelled_quantity_check'
      and conrelid = 'public.purchase_items'::regclass
  ) then
    alter table public.purchase_items
      add constraint purchase_items_cancelled_quantity_check
      check (cancelled_quantity >= 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'purchase_items_received_cancelled_quantity_check'
      and conrelid = 'public.purchase_items'::regclass
  ) then
    alter table public.purchase_items
      add constraint purchase_items_received_cancelled_quantity_check
      check (received_quantity + cancelled_quantity <= quantity);
  end if;
end
$$;

drop function if exists public.create_purchase(bigint, text, numeric, numeric, jsonb);

create or replace function public.create_purchase(
  p_supplier_id bigint,
  p_notes text,
  p_discount_amount numeric,
  p_tax_percent numeric,
  p_items jsonb,
  p_status text
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_purchase_id bigint;
  v_purchase_number text;
  v_item jsonb;
  v_item_id text;
  v_quantity integer;
  v_unit_price numeric(12,2);
  v_line_subtotal numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2);
  v_tax_percent numeric(5,2);
  v_tax_amount numeric(12,2);
  v_grand_total numeric(12,2);
  v_status text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role <> 'owner_manager' then
    raise exception 'Not authorized to create purchases' using errcode = '42501';
  end if;

  v_status := btrim(coalesce(p_status, ''));
  if v_status not in ('draft', 'ordered') then
    raise exception 'Purchase must be created as draft or ordered' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.suppliers s
    where s.id = p_supplier_id and s.status = 'active' and s.is_fictional = true
  ) then
    raise exception 'Active supplier not found' using errcode = 'P0002';
  end if;

  v_discount := coalesce(p_discount_amount, 0);
  v_tax_percent := coalesce(p_tax_percent, 0);
  if v_discount < 0 or v_tax_percent < 0 or v_tax_percent > 100 then
    raise exception 'Invalid purchase totals' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one purchase item is required' using errcode = '22023';
  end if;

  v_purchase_number :=
    'PUR-' || to_char(timezone('asia/karachi', now()), 'YYYYMMDD') ||
    '-' || lpad(nextval('public.purchase_number_seq')::text, 5, '0');

  insert into public.purchases (
    purchase_number, supplier_id, status, subtotal, discount_amount,
    tax_percent, tax_amount, grand_total, notes, is_fictional, created_by
  )
  values (
    v_purchase_number, p_supplier_id, v_status, 0, v_discount,
    v_tax_percent, 0, 0, nullif(btrim(coalesce(p_notes, '')), ''), true, v_user_id
  )
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_item_id := nullif(btrim(v_item->>'item_id'), '');
    v_quantity := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric;

    if v_item_id is null or v_quantity is null or v_quantity <= 0
       or v_unit_price is null or v_unit_price < 0 then
      raise exception 'Invalid purchase item' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.stock_items si
      where si.id = v_item_id and si.is_fictional = true
    ) then
      raise exception 'Stock item not found' using errcode = 'P0002';
    end if;

    v_line_subtotal := round(v_quantity * v_unit_price, 2);
    v_subtotal := v_subtotal + v_line_subtotal;
    insert into public.purchase_items (
      purchase_id, item_id, quantity, unit_price, line_subtotal,
      received_quantity, cancelled_quantity
    )
    values (
      v_purchase_id, v_item_id, v_quantity, v_unit_price, v_line_subtotal,
      0, 0
    );
  end loop;

  if v_discount > v_subtotal then
    raise exception 'Discount cannot exceed subtotal' using errcode = '22023';
  end if;

  v_tax_amount := round((v_subtotal - v_discount) * v_tax_percent / 100, 2);
  v_grand_total := v_subtotal - v_discount + v_tax_amount;

  update public.purchases
  set subtotal = v_subtotal,
      tax_amount = v_tax_amount,
      grand_total = v_grand_total,
      updated_at = timezone('utc', now())
  where id = v_purchase_id;

  return v_purchase_id;
end;
$$;

revoke all on function public.create_purchase(bigint, text, numeric, numeric, jsonb, text)
  from public, anon;
grant execute on function public.create_purchase(bigint, text, numeric, numeric, jsonb, text)
  to authenticated;

create or replace function public.mark_purchase_ordered(p_purchase_id bigint)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_purchase_status text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role <> 'owner_manager' then
    raise exception 'Not authorized to order purchases' using errcode = '42501';
  end if;

  update public.purchases
  set status = 'ordered',
      updated_at = timezone('utc', now())
  where id = p_purchase_id
    and status = 'draft';

  if not found then
    raise exception 'Purchase is not in draft status' using errcode = '22023';
  end if;
  return p_purchase_id;
end;
$$;

revoke all on function public.mark_purchase_ordered(bigint) from public, anon;
grant execute on function public.mark_purchase_ordered(bigint) to authenticated;

create or replace function public.receive_goods(
  p_purchase_id bigint,
  p_receipt_items jsonb,
  p_idempotency_key text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_receipt_id bigint;
  v_existing_receipt_id bigint;
  v_existing_purchase_id bigint;
  v_receipt_number text;
  v_purchase_status text;
  v_idempotency_key text;
  v_receipt_item jsonb;
  v_purchase_item_id bigint;
  v_location_id bigint;
  v_received_quantity integer;
  v_item_id text;
  v_remaining integer;
  v_current_quantity integer;
  v_movement_id bigint;
  v_total_quantity integer;
  v_total_received integer;
  v_total_cancelled integer;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role not in ('owner_manager', 'warehouse_godown_staff') then
    raise exception 'Not authorized to receive goods' using errcode = '42501';
  end if;

  v_idempotency_key := btrim(coalesce(p_idempotency_key, ''));
  if v_idempotency_key = '' or char_length(v_idempotency_key) > 100 then
    raise exception 'A valid receipt idempotency key is required' using errcode = '22023';
  end if;

  select gr.id, gr.purchase_id
  into v_existing_receipt_id, v_existing_purchase_id
  from public.goods_receipts gr
  where gr.idempotency_key = v_idempotency_key;

  if v_existing_receipt_id is not null then
    if v_existing_purchase_id = p_purchase_id then
      return jsonb_build_object('receipt_id', v_existing_receipt_id, 'duplicate', true);
    end if;
    raise exception 'Receipt idempotency key belongs to another purchase'
      using errcode = '22023';
  end if;

  select pr.status into v_purchase_status
  from public.purchases pr
  where pr.id = p_purchase_id
  for update;

  if not found then
    raise exception 'Purchase not found' using errcode = 'P0002';
  end if;
  if v_purchase_status not in ('ordered', 'partially_received') then
    raise exception 'Only ordered or partially received purchases can receive goods'
      using errcode = '22023';
  end if;
  if p_receipt_items is null or jsonb_typeof(p_receipt_items) <> 'array'
     or jsonb_array_length(p_receipt_items) = 0 then
    raise exception 'At least one received item is required' using errcode = '22023';
  end if;

  v_receipt_number :=
    'GRN-' || to_char(timezone('asia/karachi', now()), 'YYYYMMDD') ||
    '-' || lpad(nextval('public.goods_receipt_number_seq')::text, 5, '0');

  insert into public.goods_receipts (
    receipt_number, purchase_id, idempotency_key, received_by, notes
  )
  values (
    v_receipt_number, p_purchase_id, v_idempotency_key, v_user_id,
    nullif(btrim(coalesce(p_notes, '')), '')
  )
  returning id into v_receipt_id;

  for v_receipt_item in select * from jsonb_array_elements(p_receipt_items)
  loop
    v_purchase_item_id := (v_receipt_item->>'purchase_item_id')::bigint;
    v_location_id := (v_receipt_item->>'location_id')::bigint;
    v_received_quantity := (v_receipt_item->>'received_quantity')::integer;

    if v_purchase_item_id is null or v_location_id is null
       or v_received_quantity is null or v_received_quantity <= 0 then
      raise exception 'Invalid goods receipt item' using errcode = '22023';
    end if;

    select pi.item_id,
           pi.quantity - pi.received_quantity - pi.cancelled_quantity
    into v_item_id, v_remaining
    from public.purchase_items pi
    where pi.id = v_purchase_item_id
      and pi.purchase_id = p_purchase_id
    for update;

    if not found then
      raise exception 'Purchase item not found' using errcode = 'P0002';
    end if;
    if v_remaining <= 0 or v_received_quantity > v_remaining then
      raise exception 'Received quantity exceeds remaining quantity' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.godown_locations gl
      where gl.id = v_location_id and gl.is_fictional = true
    ) then
      raise exception 'Godown location not found' using errcode = 'P0002';
    end if;

    insert into public.goods_receipt_items (
      receipt_id, purchase_item_id, location_id, received_quantity
    )
    values (
      v_receipt_id, v_purchase_item_id, v_location_id, v_received_quantity
    );

    update public.purchase_items
    set received_quantity = received_quantity + v_received_quantity
    where id = v_purchase_item_id;

    select si.quantity into v_current_quantity
    from public.stock_items si
    where si.id = v_item_id
    for update;
    if not found then
      raise exception 'Stock item not found' using errcode = 'P0002';
    end if;

    update public.stock_items
    set quantity = v_current_quantity + v_received_quantity,
        location_id = v_location_id
    where id = v_item_id;

    insert into public.stock_movements (
      item_id, movement_type, quantity_delta, reason, created_by,
      purchase_id, goods_receipt_id
    )
    values (
      v_item_id, 'stock_in', v_received_quantity,
      'Goods receipt ' || v_receipt_number,
      v_user_id, p_purchase_id, v_receipt_id
    )
    returning id into v_movement_id;
  end loop;

  select coalesce(sum(quantity), 0),
         coalesce(sum(received_quantity), 0),
         coalesce(sum(cancelled_quantity), 0)
  into v_total_quantity, v_total_received, v_total_cancelled
  from public.purchase_items
  where purchase_id = p_purchase_id;

  update public.purchases
  set status = case
        when v_total_received >= v_total_quantity - v_total_cancelled
          then 'received'
        else 'partially_received'
      end,
      updated_at = timezone('utc', now())
  where id = p_purchase_id;

  return jsonb_build_object('receipt_id', v_receipt_id, 'duplicate', false);
end;
$$;

revoke all on function public.receive_goods(bigint, jsonb, text, text)
  from public, anon;
grant execute on function public.receive_goods(bigint, jsonb, text, text)
  to authenticated;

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

  update public.purchases
  set status = 'cancelled',
      updated_at = timezone('utc', now())
  where id = p_purchase_id;

  return p_purchase_id;
end;
$$;

revoke all on function public.cancel_purchase(bigint) from public, anon;
grant execute on function public.cancel_purchase(bigint) to authenticated;
