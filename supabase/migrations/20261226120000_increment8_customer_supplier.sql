-- Increment 8: Customer and Supplier Management
-- Adds fictional customer/supplier masters only. It does not add balances,
-- sales, purchases, payments, khata, returns, or deletion behavior.

create table public.customers (
  id bigint generated always as identity primary key,
  name text not null
    check (length(btrim(name)) > 0 and char_length(name) <= 150),
  phone text
    check (phone is null or char_length(phone) <= 30),
  alternate_phone text
    check (alternate_phone is null or char_length(alternate_phone) <= 30),
  address text
    check (address is null or char_length(address) <= 500),
  city text
    check (city is null or char_length(city) <= 100),
  notes text
    check (notes is null or char_length(notes) <= 500),
  status text not null default 'active'
    check (status in ('active', 'inactive')),
  is_fictional boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.suppliers (
  id bigint generated always as identity primary key,
  name text not null
    check (length(btrim(name)) > 0 and char_length(name) <= 150),
  contact_person text
    check (contact_person is null or char_length(contact_person) <= 150),
  phone text
    check (phone is null or char_length(phone) <= 30),
  alternate_phone text
    check (alternate_phone is null or char_length(alternate_phone) <= 30),
  address text
    check (address is null or char_length(address) <= 500),
  city text
    check (city is null or char_length(city) <= 100),
  notes text
    check (notes is null or char_length(notes) <= 500),
  status text not null default 'active'
    check (status in ('active', 'inactive')),
  is_fictional boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index customers_name_lower_idx
  on public.customers (lower(btrim(name)));
create index customers_phone_idx
  on public.customers (phone)
  where phone is not null;
create index customers_status_idx
  on public.customers (status);

create index suppliers_name_lower_idx
  on public.suppliers (lower(btrim(name)));
create index suppliers_phone_idx
  on public.suppliers (phone)
  where phone is not null;
create index suppliers_status_idx
  on public.suppliers (status);

alter table public.customers enable row level security;
alter table public.suppliers enable row level security;

create policy "Provisioned users can read customers"
on public.customers
for select
to authenticated
using (
  exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in (
        'owner_manager',
        'counter_staff',
        'warehouse_godown_staff'
      )
  )
);

create policy "Provisioned users can read suppliers"
on public.suppliers
for select
to authenticated
using (
  exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in (
        'owner_manager',
        'counter_staff',
        'warehouse_godown_staff'
      )
  )
);

revoke all on table public.customers from anon, authenticated;
revoke all on table public.suppliers from anon, authenticated;
grant select on table public.customers to authenticated;
grant select on table public.suppliers to authenticated;

create or replace function public.create_customer(
  p_name text,
  p_phone text,
  p_alternate_phone text,
  p_address text,
  p_city text,
  p_notes text
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_customer_id bigint;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  select p.role
  into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;

  if v_role is null
     or v_role not in ('owner_manager', 'counter_staff') then
    raise exception 'Not authorized to create customers'
      using errcode = '42501';
  end if;

  if p_name is null or btrim(p_name) = '' then
    raise exception 'A customer name is required'
      using errcode = '22023';
  end if;

  if char_length(btrim(p_name)) > 150
     or (p_phone is not null and char_length(btrim(p_phone)) > 30)
     or (p_alternate_phone is not null and char_length(btrim(p_alternate_phone)) > 30)
     or (p_address is not null and char_length(btrim(p_address)) > 500)
     or (p_city is not null and char_length(btrim(p_city)) > 100)
     or (p_notes is not null and char_length(btrim(p_notes)) > 500) then
    raise exception 'Customer fields exceed approved lengths'
      using errcode = '22023';
  end if;

  insert into public.customers (
    name,
    phone,
    alternate_phone,
    address,
    city,
    notes,
    status,
    is_fictional
  )
  values (
    btrim(p_name),
    nullif(btrim(p_phone), ''),
    nullif(btrim(p_alternate_phone), ''),
    nullif(btrim(p_address), ''),
    nullif(btrim(p_city), ''),
    nullif(btrim(p_notes), ''),
    'active',
    true
  )
  returning id into v_customer_id;

  return v_customer_id;
end;
$$;

create or replace function public.edit_customer(
  p_customer_id bigint,
  p_name text,
  p_phone text,
  p_alternate_phone text,
  p_address text,
  p_city text,
  p_notes text
)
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
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  select p.role
  into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;

  if v_role is null
     or v_role not in ('owner_manager', 'counter_staff') then
    raise exception 'Not authorized to edit customers'
      using errcode = '42501';
  end if;

  if p_name is null or btrim(p_name) = '' then
    raise exception 'A customer name is required'
      using errcode = '22023';
  end if;

  if char_length(btrim(p_name)) > 150
     or (p_phone is not null and char_length(btrim(p_phone)) > 30)
     or (p_alternate_phone is not null and char_length(btrim(p_alternate_phone)) > 30)
     or (p_address is not null and char_length(btrim(p_address)) > 500)
     or (p_city is not null and char_length(btrim(p_city)) > 100)
     or (p_notes is not null and char_length(btrim(p_notes)) > 500) then
    raise exception 'Customer fields exceed approved lengths'
      using errcode = '22023';
  end if;

  update public.customers
  set
    name = btrim(p_name),
    phone = nullif(btrim(p_phone), ''),
    alternate_phone = nullif(btrim(p_alternate_phone), ''),
    address = nullif(btrim(p_address), ''),
    city = nullif(btrim(p_city), ''),
    notes = nullif(btrim(p_notes), ''),
    updated_at = timezone('utc', now())
  where id = p_customer_id
    and is_fictional = true;

  if not found then
    raise exception 'Fictional customer not found'
      using errcode = 'P0002';
  end if;

  return p_customer_id;
end;
$$;

create or replace function public.set_customer_status(
  p_customer_id bigint,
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
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  select p.role
  into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;

  if v_role is null
     or v_role not in ('owner_manager', 'counter_staff') then
    raise exception 'Not authorized to change customer status'
      using errcode = '42501';
  end if;

  if p_status not in ('active', 'inactive') then
    raise exception 'Invalid customer status'
      using errcode = '22023';
  end if;

  update public.customers
  set
    status = p_status,
    updated_at = timezone('utc', now())
  where id = p_customer_id
    and is_fictional = true;

  if not found then
    raise exception 'Fictional customer not found'
      using errcode = 'P0002';
  end if;

  return p_customer_id;
end;
$$;

create or replace function public.create_supplier(
  p_name text,
  p_contact_person text,
  p_phone text,
  p_alternate_phone text,
  p_address text,
  p_city text,
  p_notes text
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_supplier_id bigint;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  select p.role
  into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;

  if v_role is null
     or v_role not in ('owner_manager', 'warehouse_godown_staff') then
    raise exception 'Not authorized to create suppliers'
      using errcode = '42501';
  end if;

  if p_name is null or btrim(p_name) = '' then
    raise exception 'A supplier name is required'
      using errcode = '22023';
  end if;

  if char_length(btrim(p_name)) > 150
     or (p_contact_person is not null and char_length(btrim(p_contact_person)) > 150)
     or (p_phone is not null and char_length(btrim(p_phone)) > 30)
     or (p_alternate_phone is not null and char_length(btrim(p_alternate_phone)) > 30)
     or (p_address is not null and char_length(btrim(p_address)) > 500)
     or (p_city is not null and char_length(btrim(p_city)) > 100)
     or (p_notes is not null and char_length(btrim(p_notes)) > 500) then
    raise exception 'Supplier fields exceed approved lengths'
      using errcode = '22023';
  end if;

  insert into public.suppliers (
    name,
    contact_person,
    phone,
    alternate_phone,
    address,
    city,
    notes,
    status,
    is_fictional
  )
  values (
    btrim(p_name),
    nullif(btrim(p_contact_person), ''),
    nullif(btrim(p_phone), ''),
    nullif(btrim(p_alternate_phone), ''),
    nullif(btrim(p_address), ''),
    nullif(btrim(p_city), ''),
    nullif(btrim(p_notes), ''),
    'active',
    true
  )
  returning id into v_supplier_id;

  return v_supplier_id;
end;
$$;

create or replace function public.edit_supplier(
  p_supplier_id bigint,
  p_name text,
  p_contact_person text,
  p_phone text,
  p_alternate_phone text,
  p_address text,
  p_city text,
  p_notes text
)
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
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  select p.role
  into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;

  if v_role is null
     or v_role not in ('owner_manager', 'warehouse_godown_staff') then
    raise exception 'Not authorized to edit suppliers'
      using errcode = '42501';
  end if;

  if p_name is null or btrim(p_name) = '' then
    raise exception 'A supplier name is required'
      using errcode = '22023';
  end if;

  if char_length(btrim(p_name)) > 150
     or (p_contact_person is not null and char_length(btrim(p_contact_person)) > 150)
     or (p_phone is not null and char_length(btrim(p_phone)) > 30)
     or (p_alternate_phone is not null and char_length(btrim(p_alternate_phone)) > 30)
     or (p_address is not null and char_length(btrim(p_address)) > 500)
     or (p_city is not null and char_length(btrim(p_city)) > 100)
     or (p_notes is not null and char_length(btrim(p_notes)) > 500) then
    raise exception 'Supplier fields exceed approved lengths'
      using errcode = '22023';
  end if;

  update public.suppliers
  set
    name = btrim(p_name),
    contact_person = nullif(btrim(p_contact_person), ''),
    phone = nullif(btrim(p_phone), ''),
    alternate_phone = nullif(btrim(p_alternate_phone), ''),
    address = nullif(btrim(p_address), ''),
    city = nullif(btrim(p_city), ''),
    notes = nullif(btrim(p_notes), ''),
    updated_at = timezone('utc', now())
  where id = p_supplier_id
    and is_fictional = true;

  if not found then
    raise exception 'Fictional supplier not found'
      using errcode = 'P0002';
  end if;

  return p_supplier_id;
end;
$$;

create or replace function public.set_supplier_status(
  p_supplier_id bigint,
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
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  select p.role
  into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;

  if v_role is null
     or v_role not in ('owner_manager', 'warehouse_godown_staff') then
    raise exception 'Not authorized to change supplier status'
      using errcode = '42501';
  end if;

  if p_status not in ('active', 'inactive') then
    raise exception 'Invalid supplier status'
      using errcode = '22023';
  end if;

  update public.suppliers
  set
    status = p_status,
    updated_at = timezone('utc', now())
  where id = p_supplier_id
    and is_fictional = true;

  if not found then
    raise exception 'Fictional supplier not found'
      using errcode = 'P0002';
  end if;

  return p_supplier_id;
end;
$$;

revoke all on function public.create_customer(text, text, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.edit_customer(bigint, text, text, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.set_customer_status(bigint, text)
  from public, anon, authenticated;
revoke all on function public.create_supplier(text, text, text, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.edit_supplier(bigint, text, text, text, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.set_supplier_status(bigint, text)
  from public, anon, authenticated;

grant execute on function public.create_customer(text, text, text, text, text, text)
  to authenticated;
grant execute on function public.edit_customer(bigint, text, text, text, text, text, text)
  to authenticated;
grant execute on function public.set_customer_status(bigint, text)
  to authenticated;
grant execute on function public.create_supplier(text, text, text, text, text, text, text)
  to authenticated;
grant execute on function public.edit_supplier(bigint, text, text, text, text, text, text, text)
  to authenticated;
grant execute on function public.set_supplier_status(bigint, text)
  to authenticated;
