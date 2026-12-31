-- Increment 9: Purchase and Procurement
-- Adds direct purchases, goods receipts, and receipt-linked stock movements.

create sequence public.purchase_number_seq;
create sequence public.goods_receipt_number_seq;

create table public.purchases (
  id bigint generated always as identity primary key,
  purchase_number text not null unique,
  supplier_id bigint not null references public.suppliers (id) on delete restrict,
  status text not null default 'draft'
    check (status in ('draft', 'ordered', 'partially_received', 'received', 'cancelled')),
  subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  tax_percent numeric(5,2) not null default 0 check (tax_percent >= 0 and tax_percent <= 100),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  grand_total numeric(12,2) not null default 0 check (grand_total >= 0),
  notes text check (notes is null or char_length(notes) <= 1000),
  is_fictional boolean not null default true,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.purchase_items (
  id bigint generated always as identity primary key,
  purchase_id bigint not null references public.purchases (id) on delete restrict,
  item_id text not null references public.stock_items (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  line_subtotal numeric(12,2) not null check (line_subtotal >= 0),
  received_quantity integer not null default 0 check (received_quantity >= 0),
  cancelled_quantity integer not null default 0 check (cancelled_quantity >= 0),
  check (received_quantity <= quantity),
  check (received_quantity + cancelled_quantity <= quantity)
);

create table public.goods_receipts (
  id bigint generated always as identity primary key,
  receipt_number text not null unique,
  purchase_id bigint not null references public.purchases (id) on delete restrict,
  idempotency_key text not null,
  received_by uuid not null references auth.users (id),
  received_at timestamptz not null default timezone('utc', now()),
  notes text check (notes is null or char_length(notes) <= 1000),
  unique (purchase_id, idempotency_key)
);

create table public.goods_receipt_items (
  id bigint generated always as identity primary key,
  receipt_id bigint not null references public.goods_receipts (id) on delete restrict,
  purchase_item_id bigint not null references public.purchase_items (id) on delete restrict,
  location_id bigint not null references public.godown_locations (id) on delete restrict,
  received_quantity integer not null check (received_quantity > 0)
);

alter table public.stock_movements
  add column purchase_id bigint references public.purchases (id) on delete restrict,
  add column goods_receipt_id bigint references public.goods_receipts (id) on delete restrict;

create index purchases_supplier_id_idx on public.purchases (supplier_id);
create index purchases_status_idx on public.purchases (status);
create index purchases_created_at_idx on public.purchases (created_at desc);
create index purchase_items_purchase_id_idx on public.purchase_items (purchase_id);
create index purchase_items_item_id_idx on public.purchase_items (item_id);
create index goods_receipts_purchase_id_idx on public.goods_receipts (purchase_id);
create index goods_receipt_items_receipt_id_idx on public.goods_receipt_items (receipt_id);
create index stock_movements_purchase_id_idx on public.stock_movements (purchase_id);
create index stock_movements_goods_receipt_id_idx on public.stock_movements (goods_receipt_id);

alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.goods_receipts enable row level security;
alter table public.goods_receipt_items enable row level security;

create policy "Provisioned users can read purchases"
on public.purchases for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner_manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

create policy "Provisioned users can read purchase items"
on public.purchase_items for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner_manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

create policy "Provisioned users can read goods receipts"
on public.goods_receipts for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner_manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

create policy "Provisioned users can read goods receipt items"
on public.goods_receipt_items for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner_manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

revoke all on table public.purchases from anon, authenticated;
revoke all on table public.purchase_items from anon, authenticated;
revoke all on table public.goods_receipts from anon, authenticated;
revoke all on table public.goods_receipt_items from anon, authenticated;

grant select on table public.purchases to authenticated;
grant select on table public.purchase_items to authenticated;
grant select on table public.goods_receipts to authenticated;
grant select on table public.goods_receipt_items to authenticated;

create or replace function public.create_purchase(
  p_supplier_id bigint,
  p_notes text,
  p_discount_amount numeric,
  p_tax_percent numeric,
  p_items jsonb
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
  v_supplier_exists boolean;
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

  select exists (
    select 1 from public.suppliers s
    where s.id = p_supplier_id and s.status = 'active' and s.is_fictional = true
  ) into v_supplier_exists;
  if not v_supplier_exists then
    raise exception 'Active supplier not found' using errcode = 'P0002';
  end if;

  v_discount := coalesce(p_discount_amount, 0);
  v_tax_percent := coalesce(p_tax_percent, 0);
  if v_discount < 0 or v_tax_percent < 0 or v_tax_percent > 100 then
    raise exception 'Invalid purchase totals' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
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
    v_purchase_number, p_supplier_id, 'ordered', 0, v_discount,
    v_tax_percent, 0, 0, nullif(btrim(coalesce(p_notes, '')), ''), true, v_user_id
  )
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_item_id := nullif(btrim(v_item->>'item_id'), '');
    v_quantity := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric;

    if v_item_id is null or v_quantity is null or v_quantity <= 0 or v_unit_price is null or v_unit_price < 0 then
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
      purchase_id, item_id, quantity, unit_price, line_subtotal
    )
    values (v_purchase_id, v_item_id, v_quantity, v_unit_price, v_line_subtotal);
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
  if v_purchase_status in ('received', 'cancelled') then
    raise exception 'This purchase cannot receive more goods' using errcode = '22023';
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

    select pi.item_id, pi.quantity - pi.received_quantity
    into v_item_id, v_remaining
    from public.purchase_items pi
    where pi.id = v_purchase_item_id
      and pi.purchase_id = p_purchase_id
    for update;

    if not found then
      raise exception 'Purchase item not found' using errcode = 'P0002';
    end if;
    if v_received_quantity > v_remaining then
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

  select coalesce(sum(quantity), 0), coalesce(sum(received_quantity), 0)
  into v_total_quantity, v_total_received
  from public.purchase_items
  where purchase_id = p_purchase_id;

  update public.purchases
  set status = case
        when v_total_received >= v_total_quantity then 'received'
        else 'partially_received'
      end,
      updated_at = timezone('utc', now())
  where id = p_purchase_id;

  return jsonb_build_object('receipt_id', v_receipt_id, 'duplicate', false);
end;
$$;

create or replace function public.cancel_purchase(p_purchase_id bigint)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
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

  update public.purchases
  set status = 'cancelled',
      updated_at = timezone('utc', now())
  where id = p_purchase_id
    and status not in ('received', 'cancelled');

  if not found then
    raise exception 'Purchase cannot be cancelled' using errcode = '22023';
  end if;

  return p_purchase_id;
end;
$$;

revoke all on function public.create_purchase(bigint, text, numeric, numeric, jsonb) from public, anon;
revoke all on function public.receive_goods(bigint, jsonb, text, text) from public, anon;
revoke all on function public.cancel_purchase(bigint) from public, anon;

grant execute on function public.create_purchase(bigint, text, numeric, numeric, jsonb) to authenticated;
grant execute on function public.receive_goods(bigint, jsonb, text, text) to authenticated;
grant execute on function public.cancel_purchase(bigint) to authenticated;
