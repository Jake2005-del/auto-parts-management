-- Increment 13: Sales database foundation.
-- Invoice numbers use SAL-YYYYMMDD-NNNNNN until Business Settings provides a prefix.

create sequence public.sale_invoice_number_seq;

create table public.sales (
  id bigint generated always as identity primary key,
  invoice_number text unique,
  customer_id bigint references public.customers (id) on delete restrict,
  status text not null default 'draft'
    check (status in ('draft', 'issued', 'cancelled')),
  subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  grand_total numeric(12,2) not null default 0 check (grand_total >= 0),
  payment_method text
    check (payment_method is null or payment_method = 'cash'),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'paid')),
  issue_idempotency_key text unique
    check (issue_idempotency_key is null or length(issue_idempotency_key) between 1 and 100),
  is_fictional boolean not null default true,
  created_by uuid not null references auth.users (id),
  issued_by uuid references auth.users (id),
  cancelled_by uuid references auth.users (id),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  issued_at timestamptz,
  cancelled_at timestamptz,
  check (
    (status = 'draft'
      and invoice_number is null
      and payment_method is null
      and payment_status = 'unpaid'
      and issue_idempotency_key is null
      and issued_by is null
      and issued_at is null
      and cancelled_by is null
      and cancelled_at is null)
    or
    (status = 'issued'
      and invoice_number is not null
      and payment_method is not null
      and payment_method = 'cash'
      and payment_status = 'paid'
      and issue_idempotency_key is not null
      and issued_by is not null
      and issued_at is not null
      and cancelled_by is null
      and cancelled_at is null)
    or
    (status = 'cancelled'
      and invoice_number is not null
      and payment_method is not null
      and payment_method = 'cash'
      and payment_status = 'paid'
      and issue_idempotency_key is not null
      and issued_by is not null
      and issued_at is not null
      and cancelled_by is not null
      and cancelled_at is not null)
  )
);

create table public.sale_items (
  id bigint generated always as identity primary key,
  sale_id bigint not null references public.sales (id) on delete restrict,
  line_number integer not null check (line_number > 0),
  item_id text not null references public.stock_items (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  item_name_snapshot text not null
    check (length(btrim(item_name_snapshot)) > 0),
  item_identifier_snapshot text,
  unit_selling_price numeric(12,2),
  line_total numeric(12,2),
  unique (sale_id, line_number),
  check (
    (unit_selling_price is null and line_total is null)
    or
    (unit_selling_price is not null and unit_selling_price >= 0
      and line_total is not null and line_total >= 0)
  )
);

alter table public.stock_movements
  add column sale_id bigint references public.sales (id) on delete restrict,
  add column reversal_of_movement_id bigint unique
    references public.stock_movements (id) on delete restrict,
  add constraint stock_movements_sale_reversal_check
    check (
      reversal_of_movement_id is null
      or (sale_id is not null and movement_type = 'stock_in')
    );

create index sales_customer_id_idx on public.sales (customer_id);
create index sales_status_idx on public.sales (status);
create index sales_created_at_idx on public.sales (created_at desc);
create index sale_items_sale_id_idx on public.sale_items (sale_id);
create index sale_items_item_id_idx on public.sale_items (item_id);
create index stock_movements_sale_id_idx on public.stock_movements (sale_id);
create unique index stock_movements_sale_item_out_unique_idx
  on public.stock_movements (sale_id, item_id)
  where sale_id is not null and movement_type = 'stock_out';

alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

create policy "Provisioned users can read sales"
on public.sales for select to authenticated
using (
  exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner_manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

create policy "Provisioned users can read sale items"
on public.sale_items for select to authenticated
using (
  exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner_manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

revoke all on table public.sales from public, anon, authenticated;
revoke all on table public.sale_items from public, anon, authenticated;
grant select on table public.sales to authenticated;
grant select on table public.sale_items to authenticated;
revoke all on sequence public.sale_invoice_number_seq from public, anon, authenticated;

create function public.create_sale_draft(
  p_customer_id bigint,
  p_discount_amount numeric,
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
  v_sale_id bigint;
  v_discount numeric;
  v_item jsonb;
  v_item_id text;
  v_quantity_text text;
  v_quantity_numeric numeric;
  v_quantity integer;
  v_line_number integer := 0;
  v_item_name text;
  v_item_identifier text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role not in ('owner_manager', 'counter_staff') then
    raise exception 'Not authorized to create sales' using errcode = '42501';
  end if;

  v_discount := coalesce(p_discount_amount, 0);
  if v_discount < 0
     or v_discount > 9999999999.99
     or v_discount <> round(v_discount, 2) then
    raise exception 'Invalid sale discount' using errcode = '22023';
  end if;

  if p_customer_id is not null and not exists (
    select 1 from public.customers c
    where c.id = p_customer_id
      and c.status = 'active'
      and c.is_fictional = true
  ) then
    raise exception 'Active customer not found' using errcode = 'P0002';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one sale item is required' using errcode = '22023';
  end if;

  insert into public.sales (
    customer_id, status, subtotal, discount_amount, grand_total,
    payment_method, payment_status, is_fictional, created_by
  )
  values (
    p_customer_id, 'draft', 0, v_discount, 0,
    null, 'unpaid', true, v_user_id
  )
  returning id into v_sale_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Invalid sale item' using errcode = '22023';
    end if;

    v_item_id := nullif(btrim(v_item->>'item_id'), '');
    v_quantity_text := v_item->>'quantity';
    if v_item_id is null or v_quantity_text is null
       or v_quantity_text !~ '^[0-9]+$'
       or length(v_quantity_text) > 10 then
      raise exception 'Invalid sale item' using errcode = '22023';
    end if;

    v_quantity_numeric := v_quantity_text::numeric;
    if v_quantity_numeric <= 0 or v_quantity_numeric > 2147483647 then
      raise exception 'Sale quantity must be a positive whole number'
        using errcode = '22023';
    end if;
    v_quantity := v_quantity_numeric::integer;

    select si.name, si.primary_identifier
    into v_item_name, v_item_identifier
    from public.stock_items si
    where si.id = v_item_id
      and si.is_fictional = true;
    if not found then
      raise exception 'Fictional stock item not found' using errcode = 'P0002';
    end if;

    v_line_number := v_line_number + 1;
    insert into public.sale_items (
      sale_id, line_number, item_id, quantity,
      item_name_snapshot, item_identifier_snapshot
    )
    values (
      v_sale_id, v_line_number, v_item_id, v_quantity,
      v_item_name, v_item_identifier
    );
  end loop;

  return v_sale_id;
end;
$$;

create function public.edit_sale_draft(
  p_sale_id bigint,
  p_customer_id bigint,
  p_discount_amount numeric,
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
  v_status text;
  v_discount numeric;
  v_item jsonb;
  v_item_id text;
  v_quantity_text text;
  v_quantity_numeric numeric;
  v_quantity integer;
  v_line_number integer := 0;
  v_item_name text;
  v_item_identifier text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role not in ('owner_manager', 'counter_staff') then
    raise exception 'Not authorized to edit sales' using errcode = '42501';
  end if;

  select s.status into v_status
  from public.sales s
  where s.id = p_sale_id and s.is_fictional = true
  for update;
  if not found then
    raise exception 'Sale not found' using errcode = 'P0002';
  end if;
  if v_status <> 'draft' then
    raise exception 'Only draft sales can be edited' using errcode = '22023';
  end if;

  v_discount := coalesce(p_discount_amount, 0);
  if v_discount < 0
     or v_discount > 9999999999.99
     or v_discount <> round(v_discount, 2) then
    raise exception 'Invalid sale discount' using errcode = '22023';
  end if;

  if p_customer_id is not null and not exists (
    select 1 from public.customers c
    where c.id = p_customer_id
      and c.status = 'active'
      and c.is_fictional = true
  ) then
    raise exception 'Active customer not found' using errcode = 'P0002';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one sale item is required' using errcode = '22023';
  end if;

  update public.sales
  set customer_id = p_customer_id,
      discount_amount = v_discount,
      updated_at = timezone('utc', now())
  where id = p_sale_id;

  delete from public.sale_items
  where sale_id = p_sale_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Invalid sale item' using errcode = '22023';
    end if;

    v_item_id := nullif(btrim(v_item->>'item_id'), '');
    v_quantity_text := v_item->>'quantity';
    if v_item_id is null or v_quantity_text is null
       or v_quantity_text !~ '^[0-9]+$'
       or length(v_quantity_text) > 10 then
      raise exception 'Invalid sale item' using errcode = '22023';
    end if;

    v_quantity_numeric := v_quantity_text::numeric;
    if v_quantity_numeric <= 0 or v_quantity_numeric > 2147483647 then
      raise exception 'Sale quantity must be a positive whole number'
        using errcode = '22023';
    end if;
    v_quantity := v_quantity_numeric::integer;

    select si.name, si.primary_identifier
    into v_item_name, v_item_identifier
    from public.stock_items si
    where si.id = v_item_id
      and si.is_fictional = true;
    if not found then
      raise exception 'Fictional stock item not found' using errcode = 'P0002';
    end if;

    v_line_number := v_line_number + 1;
    insert into public.sale_items (
      sale_id, line_number, item_id, quantity,
      item_name_snapshot, item_identifier_snapshot
    )
    values (
      p_sale_id, v_line_number, v_item_id, v_quantity,
      v_item_name, v_item_identifier
    );
  end loop;

  return p_sale_id;
end;
$$;

create function public.issue_sale(
  p_sale_id bigint,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_status text;
  v_customer_id bigint;
  v_existing_key text;
  v_existing_sale_id bigint;
  v_idempotency_key text;
  v_invoice_number text;
  v_line record;
  v_stock record;
  v_current_quantity integer;
  v_is_fictional boolean;
  v_item_name text;
  v_item_identifier text;
  v_selling_price numeric(12,2);
  v_required_quantity bigint;
  v_line_total numeric;
  v_subtotal numeric := 0;
  v_discount numeric;
  v_grand_total numeric;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role not in ('owner_manager', 'counter_staff') then
    raise exception 'Not authorized to issue sales' using errcode = '42501';
  end if;

  v_idempotency_key := btrim(coalesce(p_idempotency_key, ''));
  if v_idempotency_key = '' or length(v_idempotency_key) > 100 then
    raise exception 'A valid sale idempotency key is required'
      using errcode = '22023';
  end if;

  select s.status, s.customer_id, s.discount_amount, s.issue_idempotency_key
  into v_status, v_customer_id, v_discount, v_existing_key
  from public.sales s
  where s.id = p_sale_id and s.is_fictional = true
  for update;
  if not found then
    raise exception 'Sale not found' using errcode = 'P0002';
  end if;

  if v_status in ('issued', 'cancelled') then
    if v_existing_key = v_idempotency_key then
      return jsonb_build_object(
        'sale_id', p_sale_id,
        'invoice_number', (select s.invoice_number from public.sales s where s.id = p_sale_id),
        'status', v_status,
        'duplicate', true
      );
    end if;
    raise exception 'Sale has already been issued' using errcode = '22023';
  end if;

  select s.id into v_existing_sale_id
  from public.sales s
  where s.issue_idempotency_key = v_idempotency_key;
  if found then
    raise exception 'Sale idempotency key has already been used'
      using errcode = '22023';
  end if;

  if v_customer_id is not null then
    perform 1
    from public.customers c
    where c.id = v_customer_id
      and c.status = 'active'
      and c.is_fictional = true
    for update;
    if not found then
      raise exception 'Active customer not found' using errcode = 'P0002';
    end if;
  end if;

  if not exists (
    select 1 from public.sale_items si where si.sale_id = p_sale_id
  ) then
    raise exception 'At least one sale item is required' using errcode = '22023';
  end if;

  -- Lock stock rows in a stable order so concurrent sales cannot oversell.
  for v_stock in
    select distinct si.item_id
    from public.sale_items si
    where si.sale_id = p_sale_id
    order by si.item_id
  loop
    select s.quantity, s.is_fictional
    into v_current_quantity, v_is_fictional
    from public.stock_items s
    where s.id = v_stock.item_id
    for update;
    if not found or v_is_fictional is distinct from true then
      raise exception 'Fictional stock item not found' using errcode = 'P0002';
    end if;

    select sum(si.quantity)::bigint
    into v_required_quantity
    from public.sale_items si
    where si.sale_id = p_sale_id and si.item_id = v_stock.item_id;

    if v_required_quantity > v_current_quantity then
      raise exception 'Insufficient stock for sale item' using errcode = '22023';
    end if;
  end loop;

  for v_line in
    select si.id, si.item_id, si.quantity
    from public.sale_items si
    where si.sale_id = p_sale_id
    order by si.line_number
    for update
  loop
    select s.name, s.primary_identifier, s.selling_price
    into v_item_name, v_item_identifier, v_selling_price
    from public.stock_items s
    where s.id = v_line.item_id;

    if not found then
      raise exception 'Fictional stock item not found' using errcode = 'P0002';
    end if;
    if v_selling_price is null then
      raise exception 'Every sale item must have a selling price before issue'
        using errcode = '22023';
    end if;

    v_line_total := round(v_line.quantity * v_selling_price, 2);
    if v_line_total > 9999999999.99 then
      raise exception 'Sale line total exceeds the supported amount'
        using errcode = '22023';
    end if;
    v_subtotal := v_subtotal + v_line_total;
    if v_subtotal > 9999999999.99 then
      raise exception 'Sale subtotal exceeds the supported amount'
        using errcode = '22023';
    end if;

    update public.sale_items
    set item_name_snapshot = v_item_name,
        item_identifier_snapshot = v_item_identifier,
        unit_selling_price = v_selling_price,
        line_total = v_line_total
    where id = v_line.id;
  end loop;

  if v_discount > v_subtotal then
    raise exception 'Discount cannot exceed sale subtotal' using errcode = '22023';
  end if;
  v_grand_total := v_subtotal - v_discount;
  if v_grand_total > 9999999999.99 then
    raise exception 'Sale total exceeds the supported amount' using errcode = '22023';
  end if;

  v_invoice_number :=
    'SAL-' || to_char(timezone('asia/karachi', now()), 'YYYYMMDD') ||
    '-' || lpad(nextval('public.sale_invoice_number_seq')::text, 6, '0');

  for v_stock in
    select distinct si.item_id
    from public.sale_items si
    where si.sale_id = p_sale_id
    order by si.item_id
  loop
    select sum(si.quantity)::bigint
    into v_required_quantity
    from public.sale_items si
    where si.sale_id = p_sale_id and si.item_id = v_stock.item_id;

    update public.stock_items
    set quantity = quantity - v_required_quantity::integer
    where id = v_stock.item_id;

    insert into public.stock_movements (
      item_id, movement_type, quantity_delta, reason, created_by, sale_id
    )
    values (
      v_stock.item_id, 'stock_out', -v_required_quantity::integer,
      'Sale ' || v_invoice_number, v_user_id, p_sale_id
    );
  end loop;

  update public.sales
  set invoice_number = v_invoice_number,
      status = 'issued',
      subtotal = v_subtotal,
      grand_total = v_grand_total,
      payment_method = 'cash',
      payment_status = 'paid',
      issue_idempotency_key = v_idempotency_key,
      issued_by = v_user_id,
      issued_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  where id = p_sale_id;

  return jsonb_build_object(
    'sale_id', p_sale_id,
    'invoice_number', v_invoice_number,
    'status', 'issued',
    'duplicate', false
  );
end;
$$;

create function public.cancel_sale(p_sale_id bigint)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_status text;
  v_invoice_number text;
  v_movement record;
  v_quantity integer;
  v_current_quantity integer;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role <> 'owner_manager' then
    raise exception 'Not authorized to cancel sales' using errcode = '42501';
  end if;

  select s.status, s.invoice_number
  into v_status, v_invoice_number
  from public.sales s
  where s.id = p_sale_id and s.is_fictional = true
  for update;
  if not found then
    raise exception 'Sale not found' using errcode = 'P0002';
  end if;
  if v_status <> 'issued' then
    raise exception 'Only issued sales can be cancelled' using errcode = '22023';
  end if;

  if exists (
    select 1
    from (
      select si.item_id, sum(si.quantity)::bigint as quantity
      from public.sale_items si
      where si.sale_id = p_sale_id
      group by si.item_id
    ) sale_parts
    left join (
      select sm.item_id,
             count(*) as movement_count,
             sum(sm.quantity_delta)::bigint as quantity_delta
      from public.stock_movements sm
      where sm.sale_id = p_sale_id
        and sm.movement_type = 'stock_out'
      group by sm.item_id
    ) movements using (item_id)
    where coalesce(movements.movement_count, 0) <> 1
       or coalesce(movements.quantity_delta, 0) <> -sale_parts.quantity
  ) or exists (
    select 1
    from public.stock_movements sm
    where sm.sale_id = p_sale_id
      and sm.movement_type = 'stock_out'
      and not exists (
        select 1
        from public.sale_items si
        where si.sale_id = p_sale_id
          and si.item_id = sm.item_id
      )
  ) then
    raise exception 'Sale stock movement history is incomplete'
      using errcode = '22023';
  end if;

  for v_movement in
    select sm.id, sm.item_id, sm.quantity_delta
    from public.stock_movements sm
    where sm.sale_id = p_sale_id
      and sm.movement_type = 'stock_out'
    order by sm.item_id
  loop
    if v_movement.quantity_delta >= 0 then
      raise exception 'Sale stock movement history is invalid'
        using errcode = '22023';
    end if;

    v_quantity := -v_movement.quantity_delta;

    select si.quantity into v_current_quantity
    from public.stock_items si
    where si.id = v_movement.item_id
      and si.is_fictional = true
    for update;
    if not found then
      raise exception 'Fictional stock item not found' using errcode = 'P0002';
    end if;
    if v_current_quantity > 2147483647 - v_quantity then
      raise exception 'Restored stock exceeds the supported quantity'
        using errcode = '22023';
    end if;

    update public.stock_items
    set quantity = v_current_quantity + v_quantity
    where id = v_movement.item_id;

    insert into public.stock_movements (
      item_id, movement_type, quantity_delta, reason, created_by,
      sale_id, reversal_of_movement_id
    )
    values (
      v_movement.item_id, 'stock_in', v_quantity,
      'Cancellation reversal for sale ' || v_invoice_number,
      v_user_id, p_sale_id, v_movement.id
    );
  end loop;

  update public.sales
  set status = 'cancelled',
      cancelled_by = v_user_id,
      cancelled_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  where id = p_sale_id;

  return p_sale_id;
end;
$$;

revoke all on function public.create_sale_draft(bigint, numeric, jsonb)
  from public, anon, authenticated;
revoke all on function public.edit_sale_draft(bigint, bigint, numeric, jsonb)
  from public, anon, authenticated;
revoke all on function public.issue_sale(bigint, text)
  from public, anon, authenticated;
revoke all on function public.cancel_sale(bigint)
  from public, anon, authenticated;

grant execute on function public.create_sale_draft(bigint, numeric, jsonb)
  to authenticated;
grant execute on function public.edit_sale_draft(bigint, bigint, numeric, jsonb)
  to authenticated;
grant execute on function public.issue_sale(bigint, text)
  to authenticated;
grant execute on function public.cancel_sale(bigint)
  to authenticated;
