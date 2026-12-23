-- Increment 4: Stock Management
-- Creates only the minimal stock demo tables and atomic movement function.

create table public.app_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in (
    'owner_manager',
    'counter_staff',
    'warehouse_godown_staff'
  )),
  created_at timestamptz not null default timezone('utc', now())
);

create table public.stock_items (
  id text primary key,
  name text not null check (length(btrim(name)) > 0),
  quantity integer not null default 0 check (quantity >= 0),
  is_fictional boolean not null default true,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.stock_movements (
  id bigint generated always as identity primary key,
  item_id text not null references public.stock_items (id) on delete restrict,
  movement_type text not null check (movement_type in (
    'stock_in',
    'stock_out',
    'adjustment'
  )),
  quantity_delta integer not null,
  reason text not null check (length(btrim(reason)) > 0),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default timezone('utc', now()),
  check (
    (movement_type = 'stock_in' and quantity_delta > 0)
    or (movement_type = 'stock_out' and quantity_delta < 0)
    or (movement_type = 'adjustment' and quantity_delta <> 0)
  )
);

alter table public.app_profiles enable row level security;
alter table public.stock_items enable row level security;
alter table public.stock_movements enable row level security;

-- A user may read only their own role. Role writes are never exposed to users.
create policy "Users can read their own role"
on public.app_profiles
for select
to authenticated
using (user_id = auth.uid());

create policy "Provisioned users can read demo stock"
on public.stock_items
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

create policy "Provisioned users can read stock movements"
on public.stock_movements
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

-- No application role or direct stock-table write privileges are granted.
revoke all on table public.app_profiles from anon, authenticated;
revoke all on table public.stock_items from anon, authenticated;
revoke all on table public.stock_movements from anon, authenticated;

grant select on table public.app_profiles to authenticated;
grant select on table public.stock_items to authenticated;
grant select on table public.stock_movements to authenticated;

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
  v_user_id uuid;
  v_role text;
  v_current_quantity integer;
  v_quantity_delta integer;
  v_resulting_quantity integer;
  v_movement_id bigint;
  v_reason text;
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
    raise exception 'Not authorized to record stock movements'
      using errcode = '42501';
  end if;

  v_reason := btrim(p_reason);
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

  if p_movement_type = 'stock_in' then
    if p_quantity < 0 then
      raise exception 'Stock In quantity must be positive'
        using errcode = '22023';
    end if;
    v_quantity_delta := p_quantity;
  elsif p_movement_type = 'stock_out' then
    if p_quantity < 0 then
      raise exception 'Stock Out quantity must be positive'
        using errcode = '22023';
    end if;
    v_quantity_delta := -p_quantity;
  else
    v_quantity_delta := p_quantity;
  end if;

  select si.quantity
  into v_current_quantity
  from public.stock_items si
  where si.id = p_item_id
  for update;

  if not found then
    raise exception 'Stock item not found'
      using errcode = 'P0002';
  end if;

  v_resulting_quantity := v_current_quantity + v_quantity_delta;

  if v_resulting_quantity < 0 then
    raise exception 'Stock cannot be negative'
      using errcode = '22023';
  end if;

  update public.stock_items
  set quantity = v_resulting_quantity
  where id = p_item_id;

  insert into public.stock_movements (
    item_id,
    movement_type,
    quantity_delta,
    reason,
    created_by
  )
  values (
    p_item_id,
    p_movement_type,
    v_quantity_delta,
    v_reason,
    v_user_id
  )
  returning id into v_movement_id;

  return jsonb_build_object(
    'quantity', v_resulting_quantity,
    'movement_id', v_movement_id
  );
end;
$$;

revoke all on function public.record_stock_movement(text, text, integer, text)
  from public, anon;
grant execute on function public.record_stock_movement(text, text, integer, text)
  to authenticated;

-- Project-maintainer-only provisioning example; do not add this data to migrations:
-- insert into public.app_profiles (user_id, role)
-- select id, 'owner_manager'
-- from auth.users
-- where email = 'approved-owner@example.invalid';
