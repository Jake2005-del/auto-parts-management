-- Increment 18: Variant management and variant-aware inventory workflows.
-- Base stock_items.quantity remains the aggregate quantity for compatibility.
-- New and rewritten RPCs keep that aggregate synchronized with stock_variants.

create or replace function public.sync_default_stock_variant()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_variant_id bigint;
begin
  if tg_op = 'INSERT' then
    insert into public.stock_variants (
      item_id,
      origin,
      identifier,
      quantity,
      purchase_price,
      selling_price,
      location_id,
      is_active,
      is_default,
      return_allowed,
      return_days,
      warranty_allowed
    )
    values (
      new.id,
      'Unspecified',
      new.primary_identifier,
      new.quantity,
      null,
      new.selling_price,
      new.location_id,
      true,
      true,
      false,
      0,
      false
    )
    returning id into v_variant_id;
    return new;
  end if;

  update public.stock_variants
  set
    selling_price = new.selling_price,
    location_id = new.location_id,
    identifier = new.primary_identifier,
    updated_at = timezone('utc', now())
  where item_id = new.id
    and is_default;

  if not found then
    insert into public.stock_variants (
      item_id,
      origin,
      identifier,
      quantity,
      purchase_price,
      selling_price,
      location_id,
      is_active,
      is_default,
      return_allowed,
      return_days,
      warranty_allowed
    )
    values (
      new.id,
      'Unspecified',
      new.primary_identifier,
      new.quantity,
      null,
      new.selling_price,
      new.location_id,
      true,
      true,
      false,
      0,
      false
    );
  end if;

  return new;
end;
$$;

revoke all on function public.sync_default_stock_variant() from public, anon, authenticated;

create or replace function public.sync_stock_item_variant_quantity(p_item_id text)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_quantity bigint;
begin
  select coalesce(sum(sv.quantity), 0)
  into v_quantity
  from public.stock_variants sv
  where sv.item_id = p_item_id;

  if v_quantity > 2147483647 then
    raise exception 'Stock quantity exceeds the supported range'
      using errcode = '22023';
  end if;

  update public.stock_items
  set quantity = v_quantity::integer,
      updated_at = timezone('utc', now())
  where id = p_item_id
    and is_fictional = true;

  if not found then
    raise exception 'Fictional stock item not found'
      using errcode = 'P0002';
  end if;

  return v_quantity::integer;
end;
$$;

revoke all on function public.sync_stock_item_variant_quantity(text) from public, anon, authenticated;

create or replace function public.authorize_variant_policy_write()
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = auth.uid();

  if v_role = 'owner' then
    return v_role;
  end if;

  if v_role = 'manager'
     and public.has_permission('manage_inventory_variant_policies') then
    return v_role;
  end if;

  raise exception 'Not authorized to manage inventory variants'
    using errcode = '42501';
end;
$$;

revoke all on function public.authorize_variant_policy_write() from public, anon, authenticated;

create or replace function public.create_stock_variant(
  p_item_id text,
  p_origin text,
  p_quality text,
  p_identifier text,
  p_purchase_price numeric,
  p_selling_price numeric,
  p_location_id bigint,
  p_return_allowed boolean,
  p_return_days integer,
  p_warranty_allowed boolean
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_origin text;
  v_quality text;
  v_identifier text;
  v_variant_id bigint;
begin
  perform public.authorize_variant_policy_write();

  if not exists (
    select 1
    from public.stock_items si
    where si.id = p_item_id
      and si.is_fictional = true
  ) then
    raise exception 'Fictional stock item not found'
      using errcode = 'P0002';
  end if;

  v_origin := nullif(btrim(coalesce(p_origin, '')), '');
  v_quality := nullif(btrim(coalesce(p_quality, '')), '');
  v_identifier := nullif(btrim(coalesce(p_identifier, '')), '');

  if v_origin is null and v_quality is null then
    raise exception 'Enter origin or quality'
      using errcode = '22023';
  end if;
  if char_length(v_origin) > 100 or char_length(v_quality) > 100
     or char_length(v_identifier) > 150 then
    raise exception 'Variant text is too long'
      using errcode = '22023';
  end if;
  if p_purchase_price is not null
     and (p_purchase_price < 0 or p_purchase_price > 9999999999.99
          or p_purchase_price <> round(p_purchase_price, 2)) then
    raise exception 'Invalid purchase price'
      using errcode = '22023';
  end if;
  if p_selling_price is not null
     and (p_selling_price < 0 or p_selling_price > 9999999999.99
          or p_selling_price <> round(p_selling_price, 2)) then
    raise exception 'Invalid selling price'
      using errcode = '22023';
  end if;
  if p_location_id is not null
     and not exists (
       select 1
       from public.godown_locations gl
       where gl.id = p_location_id
         and gl.is_fictional = true
     ) then
    raise exception 'Godown location not found'
      using errcode = 'P0002';
  end if;
  if coalesce(p_return_allowed, false)
     and (p_return_days is null or p_return_days < 1 or p_return_days > 3650) then
    raise exception 'Return days must be between 1 and 3650'
      using errcode = '22023';
  end if;

  insert into public.stock_variants (
    item_id, origin, quality, identifier, quantity,
    purchase_price, selling_price, location_id,
    is_active, is_default, return_allowed, return_days,
    warranty_allowed
  )
  values (
    p_item_id, v_origin, v_quality, v_identifier, 0,
    p_purchase_price, p_selling_price, p_location_id,
    true, false, coalesce(p_return_allowed, false),
    case when coalesce(p_return_allowed, false) then p_return_days else 0 end,
    coalesce(p_warranty_allowed, false)
  )
  returning id into v_variant_id;

  return v_variant_id;
end;
$$;

revoke all on function public.create_stock_variant(text,text,text,text,numeric,numeric,bigint,boolean,integer,boolean)
  from public, anon, authenticated;
grant execute on function public.create_stock_variant(text,text,text,text,numeric,numeric,bigint,boolean,integer,boolean)
  to authenticated;

create or replace function public.update_stock_variant(
  p_variant_id bigint,
  p_origin text,
  p_quality text,
  p_identifier text,
  p_purchase_price numeric,
  p_selling_price numeric,
  p_location_id bigint,
  p_return_allowed boolean,
  p_return_days integer,
  p_warranty_allowed boolean
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_origin text;
  v_quality text;
  v_identifier text;
  v_item_id text;
  v_is_default boolean;
begin
  perform public.authorize_variant_policy_write();
  v_origin := nullif(btrim(coalesce(p_origin, '')), '');
  v_quality := nullif(btrim(coalesce(p_quality, '')), '');
  v_identifier := nullif(btrim(coalesce(p_identifier, '')), '');

  select sv.item_id, sv.is_default
  into v_item_id, v_is_default
  from public.stock_variants sv
  join public.stock_items si
    on si.id = sv.item_id
   and si.is_fictional = true
  where sv.id = p_variant_id
  for update;
  if not found then
    raise exception 'Stock variant not found'
      using errcode = 'P0002';
  end if;
  if v_origin is null and v_quality is null then
    raise exception 'Enter origin or quality'
      using errcode = '22023';
  end if;
  if char_length(v_origin) > 100 or char_length(v_quality) > 100
     or char_length(v_identifier) > 150 then
    raise exception 'Variant text is too long'
      using errcode = '22023';
  end if;
  if p_purchase_price is not null
     and (p_purchase_price < 0 or p_purchase_price > 9999999999.99
          or p_purchase_price <> round(p_purchase_price, 2)) then
    raise exception 'Invalid purchase price'
      using errcode = '22023';
  end if;
  if p_selling_price is not null
     and (p_selling_price < 0 or p_selling_price > 9999999999.99
          or p_selling_price <> round(p_selling_price, 2)) then
    raise exception 'Invalid selling price'
      using errcode = '22023';
  end if;
  if p_location_id is not null
     and not exists (
       select 1
       from public.godown_locations gl
       where gl.id = p_location_id
         and gl.is_fictional = true
     ) then
    raise exception 'Godown location not found'
      using errcode = 'P0002';
  end if;
  if coalesce(p_return_allowed, false)
     and (p_return_days is null or p_return_days < 1 or p_return_days > 3650) then
    raise exception 'Return days must be between 1 and 3650'
      using errcode = '22023';
  end if;

  update public.stock_variants
  set origin = v_origin,
      quality = v_quality,
      identifier = v_identifier,
      purchase_price = p_purchase_price,
      selling_price = p_selling_price,
      location_id = p_location_id,
      return_allowed = coalesce(p_return_allowed, false),
      return_days = case
        when coalesce(p_return_allowed, false) then p_return_days
        else 0
      end,
      warranty_allowed = coalesce(p_warranty_allowed, false),
      updated_at = timezone('utc', now())
  where id = p_variant_id;

  if v_is_default then
    update public.stock_items
    set selling_price = p_selling_price,
        location_id = p_location_id,
        updated_at = timezone('utc', now())
    where id = v_item_id
      and is_fictional = true;
  end if;

  return p_variant_id;
end;
$$;

revoke all on function public.update_stock_variant(bigint,text,text,text,numeric,numeric,bigint,boolean,integer,boolean)
  from public, anon, authenticated;
grant execute on function public.update_stock_variant(bigint,text,text,text,numeric,numeric,bigint,boolean,integer,boolean)
  to authenticated;

create or replace function public.set_stock_variant_active(
  p_variant_id bigint,
  p_is_active boolean
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_quantity integer;
  v_is_default boolean;
  v_item_id text;
begin
  perform public.authorize_variant_policy_write();
  select sv.quantity, sv.is_default, sv.item_id
  into v_quantity, v_is_default, v_item_id
  from public.stock_variants sv
  join public.stock_items si
    on si.id = sv.item_id
   and si.is_fictional = true
  where sv.id = p_variant_id
  for update;
  if not found then
    raise exception 'Fictional stock variant not found'
      using errcode = 'P0002';
  end if;
  if v_is_default and coalesce(p_is_active, false) = false then
    raise exception 'The default compatibility variant cannot be deactivated'
      using errcode = '22023';
  end if;
  if coalesce(p_is_active, false) = false and v_quantity > 0 then
    raise exception 'A variant with stock cannot be deactivated'
      using errcode = '22023';
  end if;
  if coalesce(p_is_active, false) = false
     and exists (
       select 1
       from public.purchase_items pi
       join public.purchases pr
         on pr.id = pi.purchase_id
        and pr.is_fictional = true
       where pi.variant_id = p_variant_id
         and pr.status in ('draft', 'ordered', 'partially_received')
         and pi.quantity - pi.received_quantity - pi.cancelled_quantity > 0
     ) then
    raise exception 'A variant with outstanding purchase quantities cannot be deactivated'
      using errcode = '22023';
  end if;
  if coalesce(p_is_active, false) = false
     and exists (
       select 1
       from public.sale_items si
       join public.sales s
         on s.id = si.sale_id
        and s.is_fictional = true
       where si.variant_id = p_variant_id
         and s.status = 'draft'
     ) then
    raise exception 'A variant used by a draft sale cannot be deactivated'
      using errcode = '22023';
  end if;

  update public.stock_variants
  set is_active = coalesce(p_is_active, false),
      updated_at = timezone('utc', now())
  where id = p_variant_id;

  return p_variant_id;
end;
$$;

revoke all on function public.set_stock_variant_active(bigint,boolean)
  from public, anon, authenticated;
grant execute on function public.set_stock_variant_active(bigint,boolean)
  to authenticated;

create or replace function public.set_default_stock_variant(p_variant_id bigint)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_item_id text;
  v_selling_price numeric(12,2);
  v_location_id bigint;
begin
  perform public.authorize_variant_policy_write();
  select sv.item_id, sv.selling_price, sv.location_id
  into v_item_id, v_selling_price, v_location_id
  from public.stock_variants sv
  join public.stock_items si
    on si.id = sv.item_id
   and si.is_fictional = true
  where sv.id = p_variant_id
    and sv.is_active
  for update;
  if not found then
    raise exception 'Active stock variant not found'
      using errcode = 'P0002';
  end if;

  update public.stock_variants
  set is_default = false,
      updated_at = timezone('utc', now())
  where item_id = v_item_id
    and is_default;

  update public.stock_variants
  set is_default = true,
      updated_at = timezone('utc', now())
  where id = p_variant_id
    and item_id = v_item_id
    and is_active;

  update public.stock_items
  set selling_price = v_selling_price,
      location_id = v_location_id,
      updated_at = timezone('utc', now())
  where id = v_item_id
    and is_fictional = true;

  return p_variant_id;
end;
$$;

revoke all on function public.set_default_stock_variant(bigint)
  from public, anon, authenticated;
grant execute on function public.set_default_stock_variant(bigint)
  to authenticated;

create or replace function public.record_stock_variant_movement(
  p_variant_id bigint,
  p_movement_type text,
  p_quantity integer,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_item_id text;
  v_current_quantity integer;
  v_delta integer;
  v_resulting_quantity integer;
  v_movement_id bigint;
  v_reason text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;
  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role = 'owner' then
    null;
  elsif v_role = 'manager'
        and public.has_permission('manage_stock_corrections') then
    null;
  else
    raise exception 'Not authorized to record stock movements'
      using errcode = '42501';
  end if;

  v_reason := btrim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'A reason is required'
      using errcode = '22023';
  end if;
  if p_movement_type not in ('stock_in', 'stock_out', 'adjustment') then
    raise exception 'Invalid movement type'
      using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity = 0 then
    raise exception 'Quantity must be a non-zero whole number'
      using errcode = '22023';
  end if;

  select sv.item_id, sv.quantity
  into v_item_id, v_current_quantity
  from public.stock_variants sv
  where sv.id = p_variant_id
    and sv.is_active
  for update;
  if not found then
    raise exception 'Active stock variant not found'
      using errcode = 'P0002';
  end if;

  if p_movement_type = 'stock_in' then
    if p_quantity < 0 then
      raise exception 'Stock In quantity must be positive'
        using errcode = '22023';
    end if;
    v_delta := p_quantity;
  elsif p_movement_type = 'stock_out' then
    if p_quantity < 0 then
      raise exception 'Stock Out quantity must be positive'
        using errcode = '22023';
    end if;
    v_delta := -p_quantity;
  else
    v_delta := p_quantity;
  end if;

  v_resulting_quantity := v_current_quantity + v_delta;
  if v_resulting_quantity < 0
     or v_resulting_quantity > 2147483647 then
    raise exception 'Stock cannot be negative or exceed the supported range'
      using errcode = '22023';
  end if;

  update public.stock_variants
  set quantity = v_resulting_quantity,
      updated_at = timezone('utc', now())
  where id = p_variant_id;

  perform public.sync_stock_item_variant_quantity(v_item_id);

  insert into public.stock_movements (
    item_id, variant_id, movement_type, quantity_delta, reason, created_by
  )
  values (
    v_item_id, p_variant_id, p_movement_type, v_delta, v_reason, v_user_id
  )
  returning id into v_movement_id;

  return jsonb_build_object(
    'quantity', v_resulting_quantity,
    'base_quantity', (
      select si.quantity
      from public.stock_items si
      where si.id = v_item_id
    ),
    'movement_id', v_movement_id
  );
end;
$$;

revoke all on function public.record_stock_variant_movement(bigint,text,integer,text)
  from public, anon, authenticated;
grant execute on function public.record_stock_variant_movement(bigint,text,integer,text)
  to authenticated;

-- Legacy stock movement RPC remains valid and now targets the compatibility
-- default variant, while variant-aware RPCs target an explicit variant.
create or replace function public.record_stock_movement(
  p_item_id text,
  p_movement_type text,
  p_quantity integer,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_variant_id bigint;
begin
  select sv.id
  into v_variant_id
  from public.stock_variants sv
  where sv.item_id = p_item_id
    and sv.is_default
    and sv.is_active
  for update;
  if not found then
    raise exception 'Default stock variant not found'
      using errcode = 'P0002';
  end if;

  return public.record_stock_variant_movement(
    v_variant_id,
    p_movement_type,
    p_quantity,
    p_reason
  );
end;
$$;

revoke all on function public.record_stock_movement(text,text,integer,text)
  from public, anon, authenticated;
grant execute on function public.record_stock_movement(text,text,integer,text)
  to authenticated;

-- Variant-aware purchase creation. Existing clients that omit variant_id
-- continue to insert on the compatibility default variant.
drop function if exists public.create_purchase(bigint,text,numeric,numeric,jsonb,text);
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
  v_variant_id bigint;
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
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;
  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role <> 'owner' then
    raise exception 'Not authorized to create purchases'
      using errcode = '42501';
  end if;

  v_status := btrim(coalesce(p_status, ''));
  if v_status not in ('draft', 'ordered') then
    raise exception 'Purchase must be created as draft or ordered'
      using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.suppliers s
    where s.id = p_supplier_id
      and s.status = 'active'
      and s.is_fictional = true
  ) then
    raise exception 'Active supplier not found'
      using errcode = 'P0002';
  end if;

  v_discount := coalesce(p_discount_amount, 0);
  v_tax_percent := coalesce(p_tax_percent, 0);
  if v_discount < 0
     or v_tax_percent < 0
     or v_tax_percent > 100
     or v_discount <> round(v_discount, 2)
     or v_tax_percent <> round(v_tax_percent, 2) then
    raise exception 'Invalid purchase totals'
      using errcode = '22023';
  end if;
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one purchase item is required'
      using errcode = '22023';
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
    v_tax_percent, 0, 0, nullif(btrim(coalesce(p_notes, '')), ''),
    true, v_user_id
  )
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Invalid purchase item'
        using errcode = '22023';
    end if;
    v_item_id := nullif(btrim(v_item->>'item_id'), '');
    v_variant_id := nullif(v_item->>'variant_id', '')::bigint;
    v_quantity := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric;

    if v_quantity is null
       or v_quantity <= 0
       or v_unit_price is null
       or v_unit_price < 0
       or v_unit_price <> round(v_unit_price, 2)
       or v_unit_price > 9999999999.99 then
      raise exception 'Invalid purchase item'
        using errcode = '22023';
    end if;

    if v_variant_id is not null then
      select sv.item_id
      into v_item_id
      from public.stock_variants sv
      where sv.id = v_variant_id
        and sv.is_active
      for update;
      if not found then
        raise exception 'Active stock variant not found'
          using errcode = 'P0002';
      end if;
    elsif v_item_id is not null then
      select sv.id
      into v_variant_id
      from public.stock_variants sv
      where sv.item_id = v_item_id
        and sv.is_default
        and sv.is_active;
      if not found then
        raise exception 'Default stock variant not found'
          using errcode = 'P0002';
      end if;
    else
      raise exception 'A stock variant or stock item is required'
        using errcode = '22023';
    end if;

    if not exists (
      select 1
      from public.stock_items si
      where si.id = v_item_id
        and si.is_fictional = true
    ) then
      raise exception 'Stock item not found'
        using errcode = 'P0002';
    end if;

    v_line_subtotal := round(v_quantity * v_unit_price, 2);
    v_subtotal := v_subtotal + v_line_subtotal;
    insert into public.purchase_items (
      purchase_id, item_id, variant_id, quantity, unit_price,
      line_subtotal, received_quantity, cancelled_quantity
    )
    values (
      v_purchase_id, v_item_id, v_variant_id, v_quantity, v_unit_price,
      v_line_subtotal, 0, 0
    );
  end loop;

  if v_discount > v_subtotal then
    raise exception 'Discount cannot exceed subtotal'
      using errcode = '22023';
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

revoke all on function public.create_purchase(bigint,text,numeric,numeric,jsonb,text)
  from public, anon, authenticated;
grant execute on function public.create_purchase(bigint,text,numeric,numeric,jsonb,text)
  to authenticated;

drop function if exists public.receive_goods(bigint,jsonb,text,text);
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
  v_variant_id bigint;
  v_unit_price numeric(12,2);
  v_remaining integer;
  v_current_quantity integer;
  v_is_default boolean;
  v_total_quantity integer;
  v_total_received integer;
  v_total_cancelled integer;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;
  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null
     or v_role not in ('owner', 'warehouse_godown_staff') then
    raise exception 'Not authorized to receive goods'
      using errcode = '42501';
  end if;

  v_idempotency_key := btrim(coalesce(p_idempotency_key, ''));
  if v_idempotency_key = ''
     or char_length(v_idempotency_key) > 100 then
    raise exception 'A valid receipt idempotency key is required'
      using errcode = '22023';
  end if;

  select gr.id, gr.purchase_id
  into v_existing_receipt_id, v_existing_purchase_id
  from public.goods_receipts gr
  where gr.idempotency_key = v_idempotency_key;
  if v_existing_receipt_id is not null then
    if v_existing_purchase_id = p_purchase_id then
      return jsonb_build_object(
        'receipt_id', v_existing_receipt_id,
        'duplicate', true
      );
    end if;
    raise exception 'Receipt idempotency key belongs to another purchase'
      using errcode = '22023';
  end if;

  select pr.status into v_purchase_status
  from public.purchases pr
  where pr.id = p_purchase_id
  for update;
  if not found then
    raise exception 'Purchase not found'
      using errcode = 'P0002';
  end if;
  if v_purchase_status not in ('ordered', 'partially_received') then
    raise exception 'Only ordered or partially received purchases can receive goods'
      using errcode = '22023';
  end if;
  if p_receipt_items is null
     or jsonb_typeof(p_receipt_items) <> 'array'
     or jsonb_array_length(p_receipt_items) = 0 then
    raise exception 'At least one received item is required'
      using errcode = '22023';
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
    v_received_quantity :=
      (v_receipt_item->>'received_quantity')::integer;
    if v_purchase_item_id is null
       or v_location_id is null
       or v_received_quantity is null
       or v_received_quantity <= 0 then
      raise exception 'Invalid goods receipt item'
        using errcode = '22023';
    end if;

    select pi.item_id,
           pi.variant_id,
           pi.quantity - pi.received_quantity - pi.cancelled_quantity,
           pi.unit_price
    into v_item_id, v_variant_id, v_remaining, v_unit_price
    from public.purchase_items pi
    where pi.id = v_purchase_item_id
      and pi.purchase_id = p_purchase_id
    for update;
    if not found then
      raise exception 'Purchase item not found'
        using errcode = 'P0002';
    end if;
    if v_variant_id is null then
      select sv.id
      into v_variant_id
      from public.stock_variants sv
      where sv.item_id = v_item_id
        and sv.is_default;
      if not found then
        raise exception 'Default stock variant not found'
          using errcode = 'P0002';
      end if;
    end if;
    if v_remaining <= 0 or v_received_quantity > v_remaining then
      raise exception 'Received quantity exceeds remaining quantity'
        using errcode = '22023';
    end if;
    if not exists (
      select 1
      from public.godown_locations gl
      where gl.id = v_location_id
        and gl.is_fictional = true
    ) then
      raise exception 'Godown location not found'
        using errcode = 'P0002';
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

    select sv.quantity, sv.is_default
    into v_current_quantity, v_is_default
    from public.stock_variants sv
    where sv.id = v_variant_id
      and sv.item_id = v_item_id
      and sv.is_active
    for update;
    if not found then
      raise exception 'Active stock variant not found'
        using errcode = 'P0002';
    end if;
    if v_current_quantity > 2147483647 - v_received_quantity then
      raise exception 'Received stock exceeds the supported quantity'
        using errcode = '22023';
    end if;

    update public.stock_variants
    set quantity = v_current_quantity + v_received_quantity,
        purchase_price = v_unit_price,
        location_id = v_location_id,
        updated_at = timezone('utc', now())
    where id = v_variant_id;

    perform public.sync_stock_item_variant_quantity(v_item_id);
    -- Only the compatibility default variant owns stock_items.location_id.
    if v_is_default then
      update public.stock_items
      set location_id = v_location_id,
          updated_at = timezone('utc', now())
      where id = v_item_id
        and is_fictional = true;
    end if;

    insert into public.stock_movements (
      item_id, variant_id, movement_type, quantity_delta, reason,
      created_by, purchase_id, goods_receipt_id
    )
    values (
      v_item_id, v_variant_id, 'stock_in', v_received_quantity,
      'Goods receipt ' || v_receipt_number,
      v_user_id, p_purchase_id, v_receipt_id
    );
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

  return jsonb_build_object(
    'receipt_id', v_receipt_id,
    'duplicate', false
  );
end;
$$;

revoke all on function public.receive_goods(bigint,jsonb,text,text)
  from public, anon, authenticated;
grant execute on function public.receive_goods(bigint,jsonb,text,text)
  to authenticated;

drop function if exists public.create_sale_draft(bigint,numeric,jsonb);
create or replace function public.create_sale_draft(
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
  v_variant_id bigint;
  v_quantity integer;
  v_quantity_text text;
  v_line_number integer := 0;
  v_item_name text;
  v_item_identifier text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;
  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role not in ('owner', 'counter_staff') then
    raise exception 'Not authorized to create sales'
      using errcode = '42501';
  end if;
  v_discount := coalesce(p_discount_amount, 0);
  if v_discount < 0
     or v_discount > 9999999999.99
     or v_discount <> round(v_discount, 2) then
    raise exception 'Invalid sale discount'
      using errcode = '22023';
  end if;
  if p_customer_id is not null and not exists (
    select 1
    from public.customers c
    where c.id = p_customer_id
      and c.status = 'active'
      and c.is_fictional = true
  ) then
    raise exception 'Active customer not found'
      using errcode = 'P0002';
  end if;
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one sale item is required'
      using errcode = '22023';
  end if;

  -- Acquire stock-item locks in stable order before the sale-item trigger locks variants.
  for v_item_id in
    select distinct coalesce(
      (
        select sv.item_id
        from public.stock_variants sv
        where sv.id =
          nullif(item_input.item->>'variant_id', '')::bigint
      ),
      nullif(btrim(item_input.item->>'item_id'), '')
    ) as item_id
    from jsonb_array_elements(p_items) as item_input(item)
    where jsonb_typeof(item_input.item) = 'object'
    order by item_id
  loop
    perform 1
    from public.stock_items si
    where si.id = v_item_id
      and si.is_fictional = true
    for update;

    if not found then
      raise exception 'Fictional stock item not found'
        using errcode = 'P0002';
    end if;
  end loop;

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
      raise exception 'Invalid sale item'
        using errcode = '22023';
    end if;
    v_variant_id := nullif(v_item->>'variant_id', '')::bigint;
    v_item_id := nullif(btrim(v_item->>'item_id'), '');
    v_quantity_text := v_item->>'quantity';
    if v_quantity_text is null
       or v_quantity_text !~ '^[0-9]+$'
       or length(v_quantity_text) > 10 then
      raise exception 'Invalid sale item'
        using errcode = '22023';
    end if;
    v_quantity := v_quantity_text::numeric;
    if v_quantity <= 0 or v_quantity > 2147483647 then
      raise exception 'Sale quantity must be a positive whole number'
        using errcode = '22023';
    end if;

    if v_variant_id is not null then
      select sv.item_id
      into v_item_id
      from public.stock_variants sv
      where sv.id = v_variant_id
        and sv.is_active
        and exists (
          select 1
          from public.stock_items si
          where si.id = sv.item_id
            and si.is_fictional = true
        );
      if not found then
        raise exception 'Active stock variant not found'
          using errcode = 'P0002';
      end if;
    elsif v_item_id is not null then
      select sv.id
      into v_variant_id
      from public.stock_variants sv
      where sv.item_id = v_item_id
        and sv.is_default
        and sv.is_active;
      if not found then
        raise exception 'Default stock variant not found'
          using errcode = 'P0002';
      end if;
    else
      raise exception 'A stock variant or stock item is required'
        using errcode = '22023';
    end if;

    select si.name, si.primary_identifier
    into v_item_name, v_item_identifier
    from public.stock_items si
    where si.id = v_item_id
      and si.is_fictional = true;
    if not found then
      raise exception 'Fictional stock item not found'
        using errcode = 'P0002';
    end if;

    v_line_number := v_line_number + 1;
    insert into public.sale_items (
      sale_id, line_number, item_id, variant_id, quantity,
      item_name_snapshot, item_identifier_snapshot
    )
    values (
      v_sale_id, v_line_number, v_item_id, v_variant_id, v_quantity,
      v_item_name, v_item_identifier
    );
  end loop;

  return v_sale_id;
end;
$$;

revoke all on function public.create_sale_draft(bigint,numeric,jsonb)
  from public, anon, authenticated;
grant execute on function public.create_sale_draft(bigint,numeric,jsonb)
  to authenticated;

drop function if exists public.edit_sale_draft(bigint,bigint,numeric,jsonb);
create or replace function public.edit_sale_draft(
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
  v_variant_id bigint;
  v_quantity_text text;
  v_quantity integer;
  v_line_number integer := 0;
  v_item_name text;
  v_item_identifier text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;
  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role not in ('owner', 'counter_staff') then
    raise exception 'Not authorized to edit sales'
      using errcode = '42501';
  end if;
  select s.status into v_status
  from public.sales s
  where s.id = p_sale_id
    and s.is_fictional = true
  for update;
  if not found then
    raise exception 'Sale not found'
      using errcode = 'P0002';
  end if;
  if v_status <> 'draft' then
    raise exception 'Only draft sales can be edited'
      using errcode = '22023';
  end if;
  v_discount := coalesce(p_discount_amount, 0);
  if v_discount < 0
     or v_discount > 9999999999.99
     or v_discount <> round(v_discount, 2) then
    raise exception 'Invalid sale discount'
      using errcode = '22023';
  end if;
  if p_customer_id is not null and not exists (
    select 1
    from public.customers c
    where c.id = p_customer_id
      and c.status = 'active'
      and c.is_fictional = true
  ) then
    raise exception 'Active customer not found'
      using errcode = 'P0002';
  end if;
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one sale item is required'
      using errcode = '22023';
  end if;

  -- Acquire stock-item locks in stable order before the sale-item trigger locks variants.
  for v_item_id in
    select distinct coalesce(
      (
        select sv.item_id
        from public.stock_variants sv
        where sv.id =
          nullif(item_input.item->>'variant_id', '')::bigint
      ),
      nullif(btrim(item_input.item->>'item_id'), '')
    ) as item_id
    from jsonb_array_elements(p_items) as item_input(item)
    where jsonb_typeof(item_input.item) = 'object'
    order by item_id
  loop
    perform 1
    from public.stock_items si
    where si.id = v_item_id
      and si.is_fictional = true
    for update;

    if not found then
      raise exception 'Fictional stock item not found'
        using errcode = 'P0002';
    end if;
  end loop;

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
      raise exception 'Invalid sale item'
        using errcode = '22023';
    end if;
    v_variant_id := nullif(v_item->>'variant_id', '')::bigint;
    v_item_id := nullif(btrim(v_item->>'item_id'), '');
    v_quantity_text := v_item->>'quantity';
    if v_quantity_text is null
       or v_quantity_text !~ '^[0-9]+$'
       or length(v_quantity_text) > 10 then
      raise exception 'Invalid sale item'
        using errcode = '22023';
    end if;
    v_quantity := v_quantity_text::numeric;
    if v_quantity <= 0 or v_quantity > 2147483647 then
      raise exception 'Sale quantity must be a positive whole number'
        using errcode = '22023';
    end if;
    if v_variant_id is not null then
      select sv.item_id
      into v_item_id
      from public.stock_variants sv
      where sv.id = v_variant_id
        and sv.is_active;
      if not found then
        raise exception 'Active stock variant not found'
          using errcode = 'P0002';
      end if;
    elsif v_item_id is not null then
      select sv.id
      into v_variant_id
      from public.stock_variants sv
      where sv.item_id = v_item_id
        and sv.is_default
        and sv.is_active;
      if not found then
        raise exception 'Default stock variant not found'
          using errcode = 'P0002';
      end if;
    else
      raise exception 'A stock variant or stock item is required'
        using errcode = '22023';
    end if;
    select si.name, si.primary_identifier
    into v_item_name, v_item_identifier
    from public.stock_items si
    where si.id = v_item_id
      and si.is_fictional = true;
    if not found then
      raise exception 'Fictional stock item not found'
        using errcode = 'P0002';
    end if;

    v_line_number := v_line_number + 1;
    insert into public.sale_items (
      sale_id, line_number, item_id, variant_id, quantity,
      item_name_snapshot, item_identifier_snapshot
    )
    values (
      p_sale_id, v_line_number, v_item_id, v_variant_id, v_quantity,
      v_item_name, v_item_identifier
    );
  end loop;

  return p_sale_id;
end;
$$;

revoke all on function public.edit_sale_draft(bigint,bigint,numeric,jsonb)
  from public, anon, authenticated;
grant execute on function public.edit_sale_draft(bigint,bigint,numeric,jsonb)
  to authenticated;

drop function if exists public.issue_sale(bigint,text);
create or replace function public.issue_sale(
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
  v_discount numeric;
  v_existing_key text;
  v_existing_sale_id bigint;
  v_idempotency_key text;
  v_invoice_number text;
  v_line record;
  v_variant record;
  v_variant_id bigint;
  v_item_id text;
  v_current_quantity integer;
  v_required_quantity bigint;
  v_item_name text;
  v_item_identifier text;
  v_variant_identifier text;
  v_selling_price numeric(12,2);
  v_line_total numeric;
  v_subtotal numeric := 0;
  v_grand_total numeric;
  v_business public.business_settings%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;
  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is null or v_role not in ('owner', 'counter_staff') then
    raise exception 'Not authorized to issue sales'
      using errcode = '42501';
  end if;
  v_idempotency_key := btrim(coalesce(p_idempotency_key, ''));
  if v_idempotency_key = ''
     or char_length(v_idempotency_key) > 100 then
    raise exception 'A valid sale idempotency key is required'
      using errcode = '22023';
  end if;

  select s.status, s.customer_id, s.discount_amount, s.issue_idempotency_key
  into v_status, v_customer_id, v_discount, v_existing_key
  from public.sales s
  where s.id = p_sale_id
    and s.is_fictional = true
  for update;
  if not found then
    raise exception 'Sale not found'
      using errcode = 'P0002';
  end if;
  if v_status in ('issued', 'cancelled') then
    if v_existing_key = v_idempotency_key then
      return jsonb_build_object(
        'sale_id', p_sale_id,
        'invoice_number',
          (select s.invoice_number from public.sales s where s.id = p_sale_id),
        'status', v_status,
        'duplicate', true
      );
    end if;
    raise exception 'Sale has already been issued'
      using errcode = '22023';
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
      raise exception 'Active customer not found'
        using errcode = 'P0002';
    end if;
  end if;
  if not exists (
    select 1
    from public.sale_items si
    where si.sale_id = p_sale_id
  ) then
    raise exception 'At least one sale item is required'
      using errcode = '22023';
  end if;

  for v_variant in
    select distinct si.variant_id, si.item_id
    from public.sale_items si
    where si.sale_id = p_sale_id
    order by si.variant_id
  loop
    v_variant_id := v_variant.variant_id;
    if v_variant_id is null then
      select sv.id
      into v_variant_id
      from public.stock_variants sv
      where sv.item_id = v_variant.item_id
        and sv.is_default;
      if not found then
        raise exception 'Default stock variant not found'
          using errcode = 'P0002';
      end if;
    end if;
    select sv.quantity, sv.item_id
    into v_current_quantity, v_item_id
    from public.stock_variants sv
    where sv.id = v_variant_id
      and sv.is_active
    for update;
    if not found then
      raise exception 'Active stock variant not found'
        using errcode = 'P0002';
    end if;
    select sum(si.quantity)::bigint
    into v_required_quantity
    from public.sale_items si
    where si.sale_id = p_sale_id
      and si.variant_id = v_variant_id;
    if v_required_quantity is null then
      select sum(si.quantity)::bigint
      into v_required_quantity
      from public.sale_items si
      where si.sale_id = p_sale_id
        and si.variant_id is null
        and si.item_id = v_item_id;
    end if;
    if v_required_quantity > v_current_quantity then
      raise exception 'Insufficient stock for sale variant'
        using errcode = '22023';
    end if;
  end loop;

  for v_line in
    select si.id, si.item_id, si.variant_id, si.quantity
    from public.sale_items si
    where si.sale_id = p_sale_id
    order by si.line_number
    for update
  loop
    if v_line.variant_id is null then
      select sv.id
      into v_variant_id
      from public.stock_variants sv
      where sv.item_id = v_line.item_id
        and sv.is_default;
    else
      v_variant_id := v_line.variant_id;
    end if;
    select si.name,
           si.primary_identifier,
           sv.identifier,
           sv.selling_price
    into v_item_name,
         v_item_identifier,
         v_variant_identifier,
         v_selling_price
    from public.stock_items si
    join public.stock_variants sv
      on sv.id = v_variant_id
     and sv.item_id = si.id
    where si.id = v_line.item_id
      and si.is_fictional = true;
    if not found then
      raise exception 'Fictional stock item or variant not found'
        using errcode = 'P0002';
    end if;
    if v_selling_price is null then
      raise exception 'Every sale variant must have a selling price before issue'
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
        item_identifier_snapshot =
          coalesce(v_variant_identifier, v_item_identifier),
        unit_selling_price = v_selling_price,
        line_total = v_line_total,
        variant_id = v_variant_id
    where id = v_line.id;
  end loop;

  if v_discount > v_subtotal then
    raise exception 'Discount cannot exceed sale subtotal'
      using errcode = '22023';
  end if;
  v_grand_total := v_subtotal - v_discount;
  if v_grand_total > 9999999999.99 then
    raise exception 'Sale total exceeds the supported amount'
      using errcode = '22023';
  end if;

  select *
  into v_business
  from public.business_settings
  where id = 1;
  if not found then
    raise exception 'Business settings are not initialized'
      using errcode = 'P0002';
  end if;
  v_invoice_number :=
    v_business.invoice_prefix ||
    to_char(timezone('asia/karachi', now()), 'YYYYMMDD') ||
    '-' || lpad(nextval('public.sale_invoice_number_seq')::text, 6, '0');

  for v_variant in
    select si.variant_id, si.item_id,
           sum(si.quantity)::bigint as required_quantity
    from public.sale_items si
    where si.sale_id = p_sale_id
    group by si.variant_id, si.item_id
    order by si.variant_id
  loop
    v_variant_id := v_variant.variant_id;
    v_item_id := v_variant.item_id;
    if v_variant_id is null then
      select sv.id
      into v_variant_id
      from public.stock_variants sv
      where sv.item_id = v_item_id
        and sv.is_default;
    end if;
    select sv.quantity
    into v_current_quantity
    from public.stock_variants sv
    where sv.id = v_variant_id
      and sv.is_active
    for update;
    if not found
       or v_variant.required_quantity > v_current_quantity then
      raise exception 'Insufficient stock for sale variant'
        using errcode = '22023';
    end if;
    update public.stock_variants
    set quantity = quantity - v_variant.required_quantity::integer,
        updated_at = timezone('utc', now())
    where id = v_variant_id;
    perform public.sync_stock_item_variant_quantity(v_item_id);

    insert into public.stock_movements (
      item_id, variant_id, movement_type, quantity_delta, reason,
      created_by, sale_id
    )
    values (
      v_item_id, v_variant_id, 'stock_out',
      -v_variant.required_quantity::integer,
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
      updated_at = timezone('utc', now()),
      shop_name_snapshot = v_business.shop_name,
      address_snapshot = v_business.address,
      phone_snapshot = v_business.phone,
      email_snapshot = v_business.email,
      currency_snapshot = v_business.currency,
      invoice_prefix_snapshot = v_business.invoice_prefix,
      invoice_footer_snapshot = v_business.invoice_footer,
      logo_object_path_snapshot = v_business.logo_object_path
  where id = p_sale_id;

  return jsonb_build_object(
    'sale_id', p_sale_id,
    'invoice_number', v_invoice_number,
    'status', 'issued',
    'duplicate', false
  );
end;
$$;

revoke all on function public.issue_sale(bigint,text)
  from public, anon, authenticated;
grant execute on function public.issue_sale(bigint,text)
  to authenticated;

drop function if exists public.cancel_sale(bigint);
create or replace function public.cancel_sale(p_sale_id bigint)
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
  v_variant_id bigint;
  v_item_id text;
  v_current_quantity integer;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;
  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role = 'owner' then
    null;
  elsif v_role = 'manager'
        and public.has_permission('cancel_sales') then
    null;
  else
    raise exception 'Not authorized to cancel sales'
      using errcode = '42501';
  end if;

  select s.status, s.invoice_number
  into v_status, v_invoice_number
  from public.sales s
  where s.id = p_sale_id
    and s.is_fictional = true
  for update;
  if not found then
    raise exception 'Sale not found'
      using errcode = 'P0002';
  end if;
  if v_status <> 'issued' then
    raise exception 'Only issued sales can be cancelled'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from (
      select si.variant_id, si.item_id,
             sum(si.quantity)::bigint as quantity
      from public.sale_items si
      where si.sale_id = p_sale_id
      group by si.variant_id, si.item_id
    ) sale_parts
    left join (
      select sm.variant_id, sm.item_id,
             count(*) as movement_count,
             sum(sm.quantity_delta)::bigint as quantity_delta
      from public.stock_movements sm
      where sm.sale_id = p_sale_id
        and sm.movement_type = 'stock_out'
      group by sm.variant_id, sm.item_id
    ) movements
      on movements.variant_id is not distinct from sale_parts.variant_id
     and movements.item_id = sale_parts.item_id
    where coalesce(movements.movement_count, 0) <> 1
       or coalesce(movements.quantity_delta, 0) <> -sale_parts.quantity
  ) then
    raise exception 'Sale stock movement history is incomplete'
      using errcode = '22023';
  end if;

  for v_movement in
    select sm.id, sm.item_id, sm.variant_id, sm.quantity_delta
    from public.stock_movements sm
    where sm.sale_id = p_sale_id
      and sm.movement_type = 'stock_out'
    order by sm.item_id, sm.variant_id
  loop
    if v_movement.quantity_delta >= 0 then
      raise exception 'Sale stock movement history is invalid'
        using errcode = '22023';
    end if;
    v_quantity := -v_movement.quantity_delta;
    v_item_id := v_movement.item_id;
    v_variant_id := v_movement.variant_id;
    if v_variant_id is null then
      select sv.id
      into v_variant_id
      from public.stock_variants sv
      where sv.item_id = v_item_id
        and sv.is_default;
    end if;
    select sv.quantity
    into v_current_quantity
    from public.stock_variants sv
    where sv.id = v_variant_id
      and sv.item_id = v_item_id
    for update;
    if not found then
      raise exception 'Stock variant not found'
        using errcode = 'P0002';
    end if;
    if v_current_quantity > 2147483647 - v_quantity then
      raise exception 'Restored stock exceeds the supported quantity'
        using errcode = '22023';
    end if;
    update public.stock_variants
    set quantity = v_current_quantity + v_quantity,
        updated_at = timezone('utc', now())
    where id = v_variant_id;
    perform public.sync_stock_item_variant_quantity(v_item_id);

    insert into public.stock_movements (
      item_id, variant_id, movement_type, quantity_delta, reason,
      created_by, sale_id, reversal_of_movement_id
    )
    values (
      v_item_id, v_variant_id, 'stock_in', v_quantity,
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

revoke all on function public.cancel_sale(bigint)
  from public, anon, authenticated;
grant execute on function public.cancel_sale(bigint)
  to authenticated;

-- Pause all stock writes while applying both migrations. These RPC revokes do
-- not block privileged owner SQL, so quiesce those writers before deployment.
-- The trigger gate below blocks app/JWT and service-role DML between migrations.
-- Run migrations through the database-owner connection without an app JWT.
-- Keep these RPCs unavailable too; do not reopen application access early.
create table if not exists public.stock_variant_migration_gate (
  singleton boolean primary key default true check (singleton),
  writes_paused boolean not null default true
);

insert into public.stock_variant_migration_gate (singleton, writes_paused)
values (true, true)
on conflict (singleton) do update
set writes_paused = true;

alter table public.stock_variant_migration_gate enable row level security;
revoke all on table public.stock_variant_migration_gate
  from public, anon, authenticated, service_role;

create or replace function public.enforce_stock_variant_migration_gate()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if exists (
    select 1
    from public.stock_variant_migration_gate g
    where g.singleton
      and g.writes_paused
  ) and (
    coalesce(auth.role(), '') in ('anon', 'authenticated', 'service_role')
    or session_user::text in ('anon', 'authenticated', 'service_role')
    or coalesce(current_setting('role', true), '') in ('anon', 'authenticated', 'service_role')
  ) then
    raise exception 'Stock writes are paused while inventory migrations are being applied'
      using errcode = '55000';
  end if;

  return null;
end;
$$;

revoke all on function public.enforce_stock_variant_migration_gate()
  from public, anon, authenticated, service_role;

drop trigger if exists stock_write_migration_gate on public.stock_items;
create trigger stock_write_migration_gate
before insert or update or delete or truncate on public.stock_items
for each statement execute function public.enforce_stock_variant_migration_gate();

drop trigger if exists stock_write_migration_gate on public.stock_variants;
create trigger stock_write_migration_gate
before insert or update or delete or truncate on public.stock_variants
for each statement execute function public.enforce_stock_variant_migration_gate();

drop trigger if exists stock_write_migration_gate on public.stock_movements;
create trigger stock_write_migration_gate
before insert or update or delete or truncate on public.stock_movements
for each statement execute function public.enforce_stock_variant_migration_gate();

drop trigger if exists stock_write_migration_gate on public.purchase_items;
create trigger stock_write_migration_gate
before insert or update or delete or truncate on public.purchase_items
for each statement execute function public.enforce_stock_variant_migration_gate();

drop trigger if exists stock_write_migration_gate on public.sale_items;
create trigger stock_write_migration_gate
before insert or update or delete or truncate on public.sale_items
for each statement execute function public.enforce_stock_variant_migration_gate();

drop trigger if exists stock_write_migration_gate on public.purchases;
create trigger stock_write_migration_gate
before insert or update or delete or truncate on public.purchases
for each statement execute function public.enforce_stock_variant_migration_gate();

drop trigger if exists stock_write_migration_gate on public.goods_receipts;
create trigger stock_write_migration_gate
before insert or update or delete or truncate on public.goods_receipts
for each statement execute function public.enforce_stock_variant_migration_gate();

drop trigger if exists stock_write_migration_gate on public.goods_receipt_items;
create trigger stock_write_migration_gate
before insert or update or delete or truncate on public.goods_receipt_items
for each statement execute function public.enforce_stock_variant_migration_gate();

drop trigger if exists stock_write_migration_gate on public.sales;
create trigger stock_write_migration_gate
before insert or update or delete or truncate on public.sales
for each statement execute function public.enforce_stock_variant_migration_gate();

revoke all on function public.create_stock_variant(text,text,text,text,numeric,numeric,bigint,boolean,integer,boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.update_stock_variant(bigint,text,text,text,numeric,numeric,bigint,boolean,integer,boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.set_stock_variant_active(bigint,boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.set_default_stock_variant(bigint)
  from public, anon, authenticated, service_role;
revoke all on function public.create_purchase(bigint,text,numeric,numeric,jsonb,text)
  from public, anon, authenticated, service_role;
revoke all on function public.create_sale_draft(bigint,numeric,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.edit_sale_draft(bigint,bigint,numeric,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.cancel_purchase(bigint)
  from public, anon, authenticated, service_role;
revoke all on function public.record_stock_variant_movement(bigint,text,integer,text)
  from public, anon, authenticated, service_role;
revoke all on function public.record_stock_movement(text,text,integer,text)
  from public, anon, authenticated, service_role;
revoke all on function public.receive_goods(bigint,jsonb,text,text)
  from public, anon, authenticated, service_role;
revoke all on function public.issue_sale(bigint,text)
  from public, anon, authenticated, service_role;
revoke all on function public.cancel_sale(bigint)
  from public, anon, authenticated, service_role;

-- Migration assertions guard variant-to-base synchronization and history links.
do $$
begin
  if exists (
    select 1
    from public.stock_items si
    left join (
      select sv.item_id, sum(sv.quantity)::integer as variant_quantity
      from public.stock_variants sv
      group by sv.item_id
    ) totals on totals.item_id = si.id
    where si.quantity <> coalesce(totals.variant_quantity, 0)
  ) then
    raise exception 'Inventory variants: base quantity differs from variant quantity aggregate';
  end if;

  if exists (
    select 1
    from public.purchase_items pi
    where pi.variant_id is null
  ) then
    raise exception 'Inventory variants: purchase history has a missing variant reference';
  end if;

  if exists (
    select 1
    from public.sale_items si
    where si.variant_id is null
  ) then
    raise exception 'Inventory variants: sale history has a missing variant reference';
  end if;

  if exists (
    select 1
    from public.stock_movements sm
    where sm.variant_id is null
  ) then
    raise exception 'Inventory variants: stock movement history has a missing variant reference';
  end if;
end;
$$;
