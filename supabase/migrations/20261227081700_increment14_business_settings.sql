-- Increment 14: Shop branding, business settings, and immutable invoice snapshots.

create table public.business_settings (
  id smallint primary key default 1 check (id = 1),
  shop_name text not null
    check (length(btrim(shop_name)) between 1 and 120),
  address text
    check (address is null or length(address) <= 500),
  phone text
    check (phone is null or length(phone) <= 40),
  email text
    check (email is null or length(email) <= 254),
  currency text not null default 'PKR'
    check (currency = 'PKR'),
  invoice_prefix text not null default 'SAL-'
    check (
      length(invoice_prefix) between 2 and 32
      and invoice_prefix ~ '^[A-Z0-9]+(-[A-Z0-9]+)*-$'
    ),
  invoice_footer text not null default 'Thank you for your business.'
    check (length(invoice_footer) <= 500),
  logo_object_path text
    check (
      logo_object_path is null
      or logo_object_path ~ '^logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
    ),
  updated_at timestamptz not null default timezone('utc', now())
);

insert into public.business_settings (id, shop_name)
values (1, 'Auto Parts');

alter table public.business_settings enable row level security;
revoke all on table public.business_settings from public, anon, authenticated;
grant select on table public.business_settings to authenticated;

create policy "Provisioned users can read business settings"
on public.business_settings
for select
to authenticated
using (
  exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner_manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'business-logos',
  'business-logos',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Provisioned users can read business logos"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'business-logos'
  and exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner_manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

create policy "Owners can upload immutable business logos"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'business-logos'
  and name ~ '^logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
  and exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role = 'owner_manager'
  )
);

create function public.save_business_settings(
  p_shop_name text,
  p_address text,
  p_phone text,
  p_email text,
  p_currency text,
  p_invoice_prefix text,
  p_invoice_footer text,
  p_logo_object_path text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_shop_name text;
  v_address text;
  v_phone text;
  v_email text;
  v_invoice_prefix text;
  v_invoice_footer text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;
  if v_role is distinct from 'owner_manager' then
    raise exception 'Not authorized to manage business settings'
      using errcode = '42501';
  end if;

  v_shop_name := btrim(coalesce(p_shop_name, ''));
  v_address := nullif(btrim(coalesce(p_address, '')), '');
  v_phone := nullif(btrim(coalesce(p_phone, '')), '');
  v_email := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_invoice_prefix := upper(btrim(coalesce(p_invoice_prefix, '')));
  v_invoice_footer := btrim(coalesce(p_invoice_footer, ''));

  if length(v_shop_name) not between 1 and 120
    or (v_address is not null and length(v_address) > 500)
    or (v_phone is not null and length(v_phone) > 40)
    or (v_email is not null and (
      length(v_email) > 254
      or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    ))
    or p_currency is distinct from 'PKR'
    or length(v_invoice_prefix) not between 2 and 32
    or v_invoice_prefix !~ '^[A-Z0-9]+(-[A-Z0-9]+)*-$'
    or length(v_invoice_footer) > 500
  then
    raise exception 'Business settings are invalid' using errcode = '22023';
  end if;

  if p_logo_object_path is not null and (
    p_logo_object_path !~ '^logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
    or not exists (
      select 1
      from storage.objects o
      where o.bucket_id = 'business-logos'
        and o.name = p_logo_object_path
    )
  ) then
    raise exception 'The selected logo is unavailable' using errcode = '22023';
  end if;

  update public.business_settings
  set shop_name = v_shop_name,
      address = v_address,
      phone = v_phone,
      email = v_email,
      currency = 'PKR',
      invoice_prefix = v_invoice_prefix,
      invoice_footer = v_invoice_footer,
      logo_object_path = p_logo_object_path,
      updated_at = timezone('utc', now())
  where id = 1;

  if not found then
    raise exception 'Business settings are not initialized'
      using errcode = 'P0002';
  end if;
end;
$$;

create function public.remove_business_logo()
returns void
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
  if v_role is distinct from 'owner_manager' then
    raise exception 'Not authorized to manage business settings'
      using errcode = '42501';
  end if;

  update public.business_settings
  set logo_object_path = null,
      updated_at = timezone('utc', now())
  where id = 1;

  if not found then
    raise exception 'Business settings are not initialized'
      using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.save_business_settings(
  text, text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.save_business_settings(
  text, text, text, text, text, text, text, text
) to authenticated;

revoke all on function public.remove_business_logo()
  from public, anon, authenticated;
grant execute on function public.remove_business_logo()
  to authenticated;

alter table public.sales
  add column shop_name_snapshot text,
  add column address_snapshot text,
  add column phone_snapshot text,
  add column email_snapshot text,
  add column currency_snapshot text
    check (currency_snapshot is null or currency_snapshot = 'PKR'),
  add column invoice_prefix_snapshot text,
  add column invoice_footer_snapshot text,
  add column logo_object_path_snapshot text;

create function public.guard_sale_business_snapshot()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if old.status <> 'draft' and (
    new.shop_name_snapshot is distinct from old.shop_name_snapshot
    or new.address_snapshot is distinct from old.address_snapshot
    or new.phone_snapshot is distinct from old.phone_snapshot
    or new.email_snapshot is distinct from old.email_snapshot
    or new.currency_snapshot is distinct from old.currency_snapshot
    or new.invoice_prefix_snapshot is distinct from old.invoice_prefix_snapshot
    or new.invoice_footer_snapshot is distinct from old.invoice_footer_snapshot
    or new.logo_object_path_snapshot is distinct from old.logo_object_path_snapshot
  ) then
    raise exception 'Issued invoice business snapshots are immutable'
      using errcode = '42501';
  end if;

  if old.status = 'draft' and new.status = 'draft' and (
    new.shop_name_snapshot is not null
    or new.address_snapshot is not null
    or new.phone_snapshot is not null
    or new.email_snapshot is not null
    or new.currency_snapshot is not null
    or new.invoice_prefix_snapshot is not null
    or new.invoice_footer_snapshot is not null
    or new.logo_object_path_snapshot is not null
  ) then
    raise exception 'Draft sales cannot have invoice business snapshots'
      using errcode = '22023';
  end if;

  if old.status = 'draft' and new.status = 'issued' and (
    new.shop_name_snapshot is null
    or new.currency_snapshot is distinct from 'PKR'
    or new.invoice_prefix_snapshot is null
    or new.invoice_footer_snapshot is null
  ) then
    raise exception 'Issued sales require complete business snapshots'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_sale_business_snapshot()
  from public, anon, authenticated;

create trigger sales_business_snapshot_guard
before update on public.sales
for each row
execute function public.guard_sale_business_snapshot();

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
  v_business public.business_settings%rowtype;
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

revoke all on function public.issue_sale(bigint, text)
  from public, anon, authenticated;
grant execute on function public.issue_sale(bigint, text)
  to authenticated;
