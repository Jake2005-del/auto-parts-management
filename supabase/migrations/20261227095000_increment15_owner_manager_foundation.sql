-- Increment 15: Owner / Manager foundation.
-- Converts existing owner_manager profiles to owner and adds auditable,
-- selected permissions for Manager accounts. It does not add variants,
-- returns, warranty workflows or direct financial permissions.

do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.app_profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format(
      'alter table public.app_profiles drop constraint %I',
      v_constraint.conname
    );
  end loop;
end
$$;

create temporary table stage_a_owner_conversions (
  user_id uuid primary key
) on commit drop;

insert into stage_a_owner_conversions (user_id)
select user_id
from public.app_profiles
where role = 'owner_manager';

update public.app_profiles
set role = 'owner'
where role = 'owner_manager';

alter table public.app_profiles
  add constraint app_profiles_role_check
  check (role in (
    'owner',
    'manager',
    'counter_staff',
    'warehouse_godown_staff'
  ));

create table public.manager_permissions (
  id bigint generated always as identity primary key,
  manager_user_id uuid not null references auth.users (id) on delete restrict,
  permission text not null check (permission in (
    'manage_inventory_variant_policies',
    'approve_customer_returns',
    'approve_warranty_claims',
    'approve_exchanges',
    'approve_supplier_returns',
    'manage_stock_corrections',
    'cancel_sales',
    'cancel_purchases'
  )),
  is_active boolean not null default true,
  granted_by uuid not null references auth.users (id) on delete restrict,
  granted_at timestamptz not null default timezone('utc', now()),
  revoked_by uuid references auth.users (id) on delete restrict,
  revoked_at timestamptz,
  unique (manager_user_id, permission)
);

create index manager_permissions_manager_idx
  on public.manager_permissions (manager_user_id)
  where is_active;

create table public.manager_permission_audit (
  id bigint generated always as identity primary key,
  manager_user_id uuid not null references auth.users (id) on delete restrict,
  permission text not null check (permission in (
    'manage_inventory_variant_policies',
    'approve_customer_returns',
    'approve_warranty_claims',
    'approve_exchanges',
    'approve_supplier_returns',
    'manage_stock_corrections',
    'cancel_sales',
    'cancel_purchases'
  )),
  action text not null check (action in ('granted', 'revoked')),
  reason text check (reason is null or char_length(reason) <= 500),
  performed_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now())
);

create index manager_permission_audit_manager_idx
  on public.manager_permission_audit (manager_user_id, created_at desc);

create table public.app_role_audit (
  id bigint generated always as identity primary key,
  target_user_id uuid not null references auth.users (id) on delete restrict,
  previous_role text,
  new_role text not null,
  reason text check (reason is null or char_length(reason) <= 500),
  performed_by uuid references auth.users (id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now())
);

insert into public.app_role_audit (
  target_user_id,
  previous_role,
  new_role,
  reason,
  performed_by
)
select
  c.user_id,
  'owner_manager',
  'owner',
  'Increment 15 migration converted the existing Owner/Manager role to Owner',
  null
from stage_a_owner_conversions c;

create index app_role_audit_target_idx
  on public.app_role_audit (target_user_id, created_at desc);

alter table public.manager_permissions enable row level security;
alter table public.manager_permission_audit enable row level security;
alter table public.app_role_audit enable row level security;

create policy "Owners can read manager permission grants"
on public.manager_permissions for select to authenticated
using (
  exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role = 'owner'
  )
);

create policy "Managers can read their own permission grants"
on public.manager_permissions for select to authenticated
using (
  manager_user_id = auth.uid()
);

create policy "Owners can read manager permission audit"
on public.manager_permission_audit for select to authenticated
using (
  exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role = 'owner'
  )
);

create policy "Owners can read role audit"
on public.app_role_audit for select to authenticated
using (
  exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role = 'owner'
  )
);

revoke all on table public.manager_permissions from public, anon, authenticated;
revoke all on table public.manager_permission_audit from public, anon, authenticated;
revoke all on table public.app_role_audit from public, anon, authenticated;

grant select on table public.manager_permissions to authenticated;
grant select on table public.manager_permission_audit to authenticated;
grant select on table public.app_role_audit to authenticated;

create or replace function public.has_permission(p_permission text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
stable
as $$
declare
  v_user_id uuid;
  v_role text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return false;
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = v_user_id;

  if v_role = 'owner' then
    return p_permission in (
      'manage_inventory_variant_policies',
      'approve_customer_returns',
      'approve_warranty_claims',
      'approve_exchanges',
      'approve_supplier_returns',
      'manage_stock_corrections',
      'cancel_sales',
      'cancel_purchases'
    );
  end if;

  if v_role IS DISTINCT FROM 'manager' then
    return false;
  end if;

  return exists (
    select 1
    from public.manager_permissions mp
    where mp.manager_user_id = v_user_id
      and mp.permission = p_permission
      and mp.is_active
  );
end;
$$;

revoke all on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;

create or replace function public.is_owner()
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role = 'owner'
  );
$$;

revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

create or replace function public.grant_manager_permission(
  p_manager_user_id uuid,
  p_permission text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_reason text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not public.is_owner() then
    raise exception 'Only an Owner can grant permissions'
      using errcode = '42501';
  end if;

  if p_permission not in (
    'manage_inventory_variant_policies',
    'approve_customer_returns',
    'approve_warranty_claims',
    'approve_exchanges',
    'approve_supplier_returns',
    'manage_stock_corrections',
    'cancel_sales',
    'cancel_purchases'
  ) then
    raise exception 'Invalid Manager permission'
      using errcode = '22023';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = p_manager_user_id
  for update;
  if v_role IS DISTINCT FROM 'manager' then
    raise exception 'Permission target must be a Manager'
      using errcode = '22023';
  end if;

  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'Permission reason is too long'
      using errcode = '22023';
  end if;

  insert into public.manager_permissions (
    manager_user_id, permission, is_active, granted_by
  )
  values (p_manager_user_id, p_permission, true, v_user_id)
  on conflict (manager_user_id, permission)
  do update set
    is_active = true,
    granted_by = v_user_id,
    granted_at = timezone('utc', now()),
    revoked_by = null,
    revoked_at = null;

  insert into public.manager_permission_audit (
    manager_user_id, permission, action, reason, performed_by
  )
  values (
    p_manager_user_id, p_permission, 'granted', v_reason, v_user_id
  );
end;
$$;

revoke all on function public.grant_manager_permission(uuid, text, text)
  from public, anon;
grant execute on function public.grant_manager_permission(uuid, text, text)
  to authenticated;

create or replace function public.revoke_manager_permission(
  p_manager_user_id uuid,
  p_permission text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_reason text;
  v_permission text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not public.is_owner() then
    raise exception 'Only an Owner can revoke permissions'
      using errcode = '42501';
  end if;

  if p_permission not in (
    'manage_inventory_variant_policies',
    'approve_customer_returns',
    'approve_warranty_claims',
    'approve_exchanges',
    'approve_supplier_returns',
    'manage_stock_corrections',
    'cancel_sales',
    'cancel_purchases'
  ) then
    raise exception 'Invalid Manager permission'
      using errcode = '22023';
  end if;

  select p.role into v_role
  from public.app_profiles p
  where p.user_id = p_manager_user_id
  for update;
  if v_role IS DISTINCT FROM 'manager' then
    raise exception 'Permission target must be a Manager'
      using errcode = '22023';
  end if;

  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'Permission reason is too long'
      using errcode = '22023';
  end if;

  update public.manager_permissions mp
  set is_active = false,
      revoked_by = v_user_id,
      revoked_at = timezone('utc', now())
  where mp.manager_user_id = p_manager_user_id
    and mp.permission = p_permission
    and mp.is_active
  returning mp.permission into v_permission;

  if v_permission is null then
    raise exception 'The Manager permission is not active'
      using errcode = '22023';
  end if;

  insert into public.manager_permission_audit (
    manager_user_id, permission, action, reason, performed_by
  )
  values (
    p_manager_user_id, p_permission, 'revoked', v_reason, v_user_id
  );
end;
$$;

revoke all on function public.revoke_manager_permission(uuid, text, text)
  from public, anon;
grant execute on function public.revoke_manager_permission(uuid, text, text)
  to authenticated;

create or replace function public.set_app_profile_role(
  p_target_user_id uuid,
  p_role text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_previous_role text;
  v_reason text;
  v_revoked_permissions text[] := '{}'::text[];
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not public.is_owner() then
    raise exception 'Only an Owner can assign roles'
      using errcode = '42501';
  end if;

  if p_target_user_id = v_user_id then
    raise exception 'An Owner cannot change the current Owner role'
      using errcode = '22023';
  end if;

  if p_role not in ('manager', 'counter_staff', 'warehouse_godown_staff') then
    raise exception 'Role assignment must use Manager, Counter Staff, or Warehouse Staff'
      using errcode = '22023';
  end if;

  select p.role into v_previous_role
  from public.app_profiles p
  where p.user_id = p_target_user_id
  for update;

  if v_previous_role = 'owner' then
    raise exception 'Existing Owner roles cannot be changed here'
      using errcode = '22023';
  end if;

  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'Role change reason is too long'
      using errcode = '22023';
  end if;

  insert into public.app_profiles (user_id, role)
  values (p_target_user_id, p_role)
  on conflict (user_id)
  do update set role = excluded.role;

  if p_role <> 'manager' then
    with revoked as (
      update public.manager_permissions mp
      set is_active = false,
          revoked_by = v_user_id,
          revoked_at = timezone('utc', now())
      where mp.manager_user_id = p_target_user_id
        and mp.is_active
      returning mp.permission
    )
    select coalesce(array_agg(revoked.permission), '{}'::text[])
    into v_revoked_permissions
    from revoked;

    insert into public.manager_permission_audit (
      manager_user_id, permission, action, reason, performed_by
    )
    select
      p_target_user_id,
      revoked.permission,
      'revoked',
      coalesce(v_reason, 'Automatic revocation because the user is no longer a Manager'),
      v_user_id
    from unnest(v_revoked_permissions) as revoked(permission);
  end if;

  insert into public.app_role_audit (
    target_user_id, previous_role, new_role, reason, performed_by
  )
  values (
    p_target_user_id, v_previous_role, p_role, v_reason, v_user_id
  );
end;
$$;

revoke all on function public.set_app_profile_role(uuid, text, text)
  from public, anon;
grant execute on function public.set_app_profile_role(uuid, text, text)
  to authenticated;

create or replace function public.get_role_management_overview()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
stable
as $$
begin
  if not public.is_owner() then
    raise exception 'Only an Owner can view role management'
      using errcode = '42501';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'user_id', u.id,
          'email', u.email,
          'role', p.role
        )
        order by lower(coalesce(u.email, u.id::text)), u.id
      )
      from auth.users u
      left join public.app_profiles p on p.user_id = u.id
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.get_role_management_overview() from public, anon;
grant execute on function public.get_role_management_overview() to authenticated;

create or replace function public.get_manager_permission_overview()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
stable
as $$
begin
  if not public.is_owner() then
    raise exception 'Only an Owner can view Manager permissions'
      using errcode = '42501';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'user_id', p.user_id,
          'email', u.email,
          'role', p.role,
          'permissions',
          coalesce(
            (
              select jsonb_agg(mp.permission order by mp.permission)
              from public.manager_permissions mp
              where mp.manager_user_id = p.user_id
                and mp.is_active
            ),
            '[]'::jsonb
          )
        )
        order by lower(coalesce(u.email, p.user_id::text)), p.user_id
      )
      from public.app_profiles p
      left join auth.users u on u.id = p.user_id
      where p.role = 'manager'
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.get_manager_permission_overview() from public, anon;
grant execute on function public.get_manager_permission_overview() to authenticated;

create or replace function public.get_permission_audit()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
stable
as $$
begin
  if not public.is_owner() then
    raise exception 'Only an Owner can view permission audit'
      using errcode = '42501';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'manager_user_id', a.manager_user_id,
          'manager_email', mu.email,
          'permission', a.permission,
          'action', a.action,
          'reason', a.reason,
          'performed_by', a.performed_by,
          'performer_email', pu.email,
          'created_at', a.created_at
        )
        order by a.created_at desc, a.id desc
      )
      from (
        select *
        from public.manager_permission_audit
        order by created_at desc, id desc
        limit 100
      ) a
      left join auth.users mu on mu.id = a.manager_user_id
      left join auth.users pu on pu.id = a.performed_by
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.get_permission_audit() from public, anon;
grant execute on function public.get_permission_audit() to authenticated;

create or replace function public.reject_append_only_audit_change()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception 'Audit history is append-only'
    using errcode = '42501';
  return null;
end;
$$;

revoke all on function public.reject_append_only_audit_change()
  from public, anon, authenticated;

create trigger manager_permission_audit_append_only
before update or delete on public.manager_permission_audit
for each row
execute function public.reject_append_only_audit_change();

create trigger app_role_audit_append_only
before update or delete on public.app_role_audit
for each row
execute function public.reject_append_only_audit_change();

-- Owner may list provisioned roles for role management.
create policy "Owners can read all app profiles"
on public.app_profiles for select to authenticated
using (
  public.is_owner()
);

-- Explicitly recreate existing provisioned-user read policies so Manager
-- accounts receive the same read access as the other provisioned roles.
drop policy if exists "Provisioned users can read demo stock"
  on public.stock_items;
create policy "Provisioned users can read demo stock"
on public.stock_items for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read stock movements"
  on public.stock_movements;
create policy "Provisioned users can read stock movements"
on public.stock_movements for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read godown locations"
  on public.godown_locations;
create policy "Provisioned users can read godown locations"
on public.godown_locations for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read customers"
  on public.customers;
create policy "Provisioned users can read customers"
on public.customers for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read suppliers"
  on public.suppliers;
create policy "Provisioned users can read suppliers"
on public.suppliers for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read purchases"
  on public.purchases;
create policy "Provisioned users can read purchases"
on public.purchases for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read purchase items"
  on public.purchase_items;
create policy "Provisioned users can read purchase items"
on public.purchase_items for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read goods receipts"
  on public.goods_receipts;
create policy "Provisioned users can read goods receipts"
on public.goods_receipts for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read goods receipt items"
  on public.goods_receipt_items;
create policy "Provisioned users can read goods receipt items"
on public.goods_receipt_items for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read sales"
  on public.sales;
create policy "Provisioned users can read sales"
on public.sales for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read sale items"
  on public.sale_items;
create policy "Provisioned users can read sale items"
on public.sale_items for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Provisioned users can read business settings"
  on public.business_settings;
create policy "Provisioned users can read business settings"
on public.business_settings for select to authenticated
using (
  exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

-- Recreate the Storage policies independently so both USING and WITH CHECK
-- remain present and reflect the new owner role.
drop policy if exists "Provisioned users can read business logos"
  on storage.objects;
create policy "Provisioned users can read business logos"
on storage.objects for select to authenticated
using (
  bucket_id = 'business-logos'
  and exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in ('owner', 'manager', 'counter_staff', 'warehouse_godown_staff')
  )
);

drop policy if exists "Owners can upload immutable business logos"
  on storage.objects;
create policy "Owners can upload immutable business logos"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'business-logos'
  and name ~ '^logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
  and exists (
    select 1 from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role = 'owner'
  )
);

-- Explicitly rewrite the existing RPC names that contain owner_manager.
-- A missing function or unmatched role text is migration-failing by design.
do $$
declare
  v_name text;
  v_function record;
  v_original_definition text;
  v_definition text;
  v_expected_names text[] := array[
    'record_stock_movement',
    'create_stock_item',
    'edit_stock_item',
    'create_godown_location',
    'edit_godown_location',
    'assign_stock_item_location',
    'create_customer',
    'edit_customer',
    'set_customer_status',
    'create_supplier',
    'edit_supplier',
    'set_supplier_status',
    'create_purchase',
    'receive_goods',
    'mark_purchase_ordered',
    'cancel_purchase',
    'create_sale_draft',
    'edit_sale_draft',
    'issue_sale',
    'cancel_sale',
    'save_business_settings',
    'remove_business_logo'
  ];
begin
  foreach v_name in array v_expected_names
  loop
    if not exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = v_name
        and p.prokind in ('f', 'p')
    ) then
      raise exception 'Stage A migration expected RPC %. Did it exist after migration 14?',
        v_name;
    end if;
  end loop;

  for v_function in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any(v_expected_names)
      and p.prokind in ('f', 'p')
  loop
    v_original_definition := pg_get_functiondef(v_function.oid);
    if v_original_definition not like '%owner_manager%' then
      continue;
    end if;

    v_definition := replace(
      v_original_definition,
      'owner_manager',
      'owner'
    );

    if v_original_definition like '%Not authorized to cancel sales%' then
      v_definition := replace(
        v_definition,
        'v_role <> ''owner''',
        '(v_role <> ''owner'' and not public.has_permission(''cancel_sales''))'
      );
    end if;

    if v_original_definition like '%Not authorized to cancel purchases%' then
      v_definition := replace(
        v_definition,
        'v_role <> ''owner''',
        '(v_role <> ''owner'' and not public.has_permission(''cancel_purchases''))'
      );
    end if;

    if v_original_definition like '%Not authorized to record stock movements%' then
      v_definition := replace(
        v_definition,
        'v_role not in (''owner'', ''counter_staff'')',
        '(v_role not in (''owner'', ''counter_staff'')
          and not (v_role = ''manager''
                   and public.has_permission(''manage_stock_corrections'')))'
      );
    end if;

    execute v_definition;
  end loop;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
      and pg_get_functiondef(p.oid) like '%owner_manager%'
  ) then
    raise exception 'Stage A RPC rewrite left owner_manager references behind';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
      and p.proname = 'cancel_sale'
      and pg_get_functiondef(p.oid) like '%public.has_permission(''cancel_sales'')%'
  ) then
    raise exception 'cancel_sale RPC does not contain cancel_sales permission enforcement';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
      and p.proname = 'cancel_purchase'
      and pg_get_functiondef(p.oid) like '%public.has_permission(''cancel_purchases'')%'
  ) then
    raise exception 'cancel_purchase RPC does not contain cancel_purchases permission enforcement';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
      and p.proname = 'record_stock_movement'
      and pg_get_functiondef(p.oid) like '%public.has_permission(''manage_stock_corrections'')%'
  ) then
    raise exception 'record_stock_movement RPC does not contain manage_stock_corrections permission enforcement';
  end if;
end
$$;

do $$
declare
  v_remaining_public integer;
  v_remaining_storage integer;
  v_expected_migration_audits integer;
  v_actual_migration_audits integer;
begin
  select count(*) into v_expected_migration_audits
  from stage_a_owner_conversions;
  select count(*) into v_actual_migration_audits
  from public.app_role_audit
  where previous_role = 'owner_manager'
    and new_role = 'owner'
    and reason = 'Increment 15 migration converted the existing Owner/Manager role to Owner'
    and performed_by is null;
  if v_actual_migration_audits <> v_expected_migration_audits then
    raise exception 'Stage A migration audit count mismatch: expected %, found %',
      v_expected_migration_audits,
      v_actual_migration_audits;
  end if;

  select count(*)
  into v_remaining_public
  from pg_policies
  where schemaname = 'public'
    and (
      coalesce(qual, '') like '%owner_manager%'
      or coalesce(with_check, '') like '%owner_manager%'
    );
  if v_remaining_public <> 0 then
    raise exception 'Stage A left % public RLS policy expression(s) using owner_manager',
      v_remaining_public;
  end if;

  select count(*)
  into v_remaining_storage
  from pg_policies
  where schemaname = 'storage'
    and (
      coalesce(qual, '') like '%owner_manager%'
      or coalesce(with_check, '') like '%owner_manager%'
    );
  if v_remaining_storage <> 0 then
    raise exception 'Stage A left % Storage policy expression(s) using owner_manager',
      v_remaining_storage;
  end if;
end
$$;
