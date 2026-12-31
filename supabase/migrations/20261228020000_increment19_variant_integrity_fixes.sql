-- Increment 19: Variant integrity fixes.
-- Corrects receiving location ownership, policy history, issued-sale snapshots,
-- pending-workflow deactivation checks, and variant-aware concurrency.
-- Requires Increment 18's variant RPCs and the Increment 17 variant tables/triggers.
-- Reopens stock-write RPC access only after all corrected definitions are installed.

do $$
begin
  if to_regclass('public.stock_variants') is null
     or to_regprocedure('public.authorize_variant_policy_write()') is null
     or to_regprocedure('public.sync_default_stock_variant()') is null
     or to_regprocedure('public.sync_stock_item_variant_quantity(text)') is null
     or to_regclass('public.stock_variant_migration_gate') is null
     or to_regprocedure('public.enforce_stock_variant_migration_gate()') is null then
    raise exception 'Increment 19 requires the Increment 17 and 18 variant foundation';
  end if;
end;
$$;

drop trigger if exists stock_items_default_variant_sync on public.stock_items;

-- The default variant is canonical for legacy identifier/price/location fields.
-- Reconcile any Increment 18 drift before restoring the base-to-default trigger.
update public.stock_items si
set primary_identifier = sv.identifier,
    selling_price = sv.selling_price,
    location_id = sv.location_id
from public.stock_variants sv
where sv.item_id = si.id
  and sv.is_default
  and si.is_fictional = true;

alter table public.sale_items
  add column if not exists return_allowed_snapshot boolean,
  add column if not exists return_days_snapshot integer,
  add column if not exists warranty_allowed_snapshot boolean,
  add column if not exists origin_snapshot text,
  add column if not exists quality_snapshot text;

alter table public.sale_items
  drop constraint if exists sale_items_return_snapshot_check;

alter table public.sale_items
  add constraint sale_items_return_snapshot_check
    check (
      (return_allowed_snapshot is null
       and return_days_snapshot is null
       and warranty_allowed_snapshot is null)
      or
      (return_allowed_snapshot is not null
       and return_days_snapshot is not null
       and warranty_allowed_snapshot is not null
       and return_days_snapshot between 0 and 3650
       and (not return_allowed_snapshot or return_days_snapshot >= 1))
    );

alter table public.sale_items
  drop constraint if exists sale_items_variant_snapshot_check;

alter table public.sale_items
  add constraint sale_items_variant_snapshot_check
    check (
       (return_allowed_snapshot is null
        and origin_snapshot is null
        and quality_snapshot is null)
       or return_allowed_snapshot is not null
    );

-- Backfill issued and cancelled sale lines with the then-current variant
-- policy, which is the only available historical value for pre-Increment-19
-- records. Later policy updates do not mutate these snapshots.
update public.sale_items si
set
  origin_snapshot = sv.origin,
  quality_snapshot = sv.quality,
  return_allowed_snapshot = coalesce(sv.return_allowed, false),
  return_days_snapshot = case
    when coalesce(sv.return_allowed, false) then coalesce(sv.return_days, 0)
    else 0
  end,
  warranty_allowed_snapshot = coalesce(sv.warranty_allowed, false)
from public.sales s,
     public.stock_variants sv
where s.id = si.sale_id
  and sv.id = si.variant_id
  and s.status in ('issued', 'cancelled')
  and si.variant_id is not null
  and si.return_allowed_snapshot is null;

create table public.stock_variant_policy_history (
  id bigint generated always as identity primary key,
  variant_id bigint not null
    references public.stock_variants (id) on delete restrict,
  item_id text not null
    references public.stock_items (id) on delete restrict,
  action text not null
    check (action in ('created', 'updated', 'activated', 'deactivated')),
  previous_return_allowed boolean,
  previous_return_days integer,
  previous_warranty_allowed boolean,
  new_return_allowed boolean not null,
  new_return_days integer not null
    check (new_return_days between 0 and 3650),
  new_warranty_allowed boolean not null,
  changed_by uuid not null references auth.users (id),
  changed_at timestamptz not null default now(),
  constraint stock_variant_policy_history_return_check
    check (
      (not new_return_allowed or new_return_days >= 1)
      and
      (new_return_allowed or new_return_days = 0)
    )
);

create index stock_variant_policy_history_variant_idx
  on public.stock_variant_policy_history (variant_id, changed_at desc);

alter table public.stock_variant_policy_history enable row level security;

create policy "Owners can read variant policy history"
on public.stock_variant_policy_history
for select
to authenticated
using (
  exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role = 'owner'
  )
);

create policy "Authorized managers can read variant policy history"
on public.stock_variant_policy_history
for select
to authenticated
using (
  public.has_permission('manage_inventory_variant_policies')
);

revoke all on table public.stock_variant_policy_history
  from public, anon, authenticated;
grant select on table public.stock_variant_policy_history
  to authenticated;
revoke insert, update, delete, truncate
  on table public.stock_variant_policy_history
  from service_role;

create or replace function public.reject_stock_variant_policy_history_mutation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  raise exception 'Inventory variant policy history is append-only'
    using errcode = '55000';
  return null;
end;
$$;

revoke all on function public.reject_stock_variant_policy_history_mutation()
  from public, anon, authenticated, service_role;

create trigger stock_variant_policy_history_reject_row_mutation
before update or delete on public.stock_variant_policy_history
for each row
execute function public.reject_stock_variant_policy_history_mutation();

create trigger stock_variant_policy_history_reject_truncate
before truncate on public.stock_variant_policy_history
for each statement
execute function public.reject_stock_variant_policy_history_mutation();

alter table public.stock_variant_policy_history
  enable always trigger stock_variant_policy_history_reject_row_mutation;
alter table public.stock_variant_policy_history
  enable always trigger stock_variant_policy_history_reject_truncate;

comment on table public.stock_variant_policy_history is
  'Append-only audit records for inventory variant return and warranty policy changes.';

comment on column public.sale_items.origin_snapshot is
  'Variant origin copied at sale issue time; older issued sales use the then-current variant value.';

comment on column public.sale_items.quality_snapshot is
  'Variant quality copied at sale issue time; older issued sales use the then-current variant value.';

-- Serialize aggregate recalculation after locking the base item row. Without
-- this lock, simultaneous movements on different variants can write a stale sum.
create or replace function public.sync_stock_item_variant_quantity(p_item_id text)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_quantity bigint;
begin
  perform 1
  from public.stock_items si
  where si.id = p_item_id
    and si.is_fictional = true
  for update;

  if not found then
    raise exception 'Fictional stock item not found'
      using errcode = 'P0002';
  end if;

  select coalesce(sum(sv.quantity), 0)
  into v_quantity
  from public.stock_variants sv
  where sv.item_id = p_item_id;

  if v_quantity > 2147483647 then
    raise exception 'Stock quantity exceeds the supported range'
      using errcode = '22023';
  end if;

  update public.stock_items
  set quantity = v_quantity::integer
  where id = p_item_id
    and is_fictional = true;

  return v_quantity::integer;
end;
$$;

revoke all on function public.sync_stock_item_variant_quantity(text)
  from public, anon, authenticated;

-- Quantity aggregates are variant-owned now; syncing one must not invoke the
-- legacy trigger that writes the default variant back while a movement holds a
-- different variant lock.
create trigger stock_items_default_variant_sync
after update of primary_identifier, selling_price, location_id
on public.stock_items
for each row
execute function public.sync_default_stock_variant();

-- Sale-item writes lock the base item before the variant. The variant row lock
-- makes active-state validation atomic with deactivation.
create or replace function public.ensure_stock_variant_item_match()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_default_variant_id bigint;
begin
  if tg_table_name = 'sale_items' then
    perform 1
    from public.stock_items si
    where si.id = new.item_id
      and si.is_fictional = true
    for update;

    if not found then
      raise exception 'Fictional stock item not found'
        using errcode = 'P0002';
    end if;
  end if;

  if new.variant_id is null then
    select sv.id
    into v_default_variant_id
    from public.stock_variants sv
    where sv.item_id = new.item_id
      and sv.is_default;

    if v_default_variant_id is null then
      raise exception 'No default stock variant exists for stock item %', new.item_id
        using errcode = '23503';
    end if;

    new.variant_id := v_default_variant_id;
  end if;

  if tg_table_name = 'sale_items' then
    perform 1
    from public.stock_variants sv
    where sv.id = new.variant_id
      and sv.item_id = new.item_id
      and sv.is_active
    for update;

    if not found then
      if exists (
        select 1
        from public.stock_variants sv
        where sv.id = new.variant_id
          and sv.item_id = new.item_id
      ) then
        raise exception 'Only active stock variants can be added to a sale'
          using errcode = '22023';
      end if;

      raise exception 'Variant does not belong to the stock item'
        using errcode = '23514';
    end if;
  elsif not exists (
    select 1
    from public.stock_variants sv
    where sv.id = new.variant_id
      and sv.item_id = new.item_id
  ) then
    raise exception 'Variant does not belong to the stock item'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.ensure_stock_variant_item_match()
  from public, anon, authenticated;

-- The existing base-item unique index prevents one sale from storing multiple
-- variants of the same stock item. Replace it with a variant-aware index.
drop index if exists public.stock_movements_sale_item_out_unique_idx;

create unique index stock_movements_sale_variant_out_unique_idx
  on public.stock_movements (sale_id, item_id, variant_id)
  where sale_id is not null
    and movement_type = 'stock_out'
    and variant_id is not null;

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
  v_actor uuid;
begin
  v_actor := auth.uid();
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
  if char_length(v_origin) > 100
     or char_length(v_quality) > 100
     or char_length(v_identifier) > 150 then
    raise exception 'Variant text is too long'
      using errcode = '22023';
  end if;
  if p_purchase_price is not null
     and (p_purchase_price < 0
          or p_purchase_price > 9999999999.99
          or p_purchase_price <> round(p_purchase_price, 2)) then
    raise exception 'Invalid purchase price'
      using errcode = '22023';
  end if;
  if p_selling_price is not null
     and (p_selling_price < 0
          or p_selling_price > 9999999999.99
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
     and (p_return_days is null
          or p_return_days < 1
          or p_return_days > 3650) then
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
    case
      when coalesce(p_return_allowed, false) then p_return_days
      else 0
    end,
    coalesce(p_warranty_allowed, false)
  )
  returning id into v_variant_id;

  insert into public.stock_variant_policy_history (
    variant_id, item_id, action,
    previous_return_allowed, previous_return_days,
    previous_warranty_allowed,
    new_return_allowed, new_return_days, new_warranty_allowed,
    changed_by
  )
  values (
    v_variant_id, p_item_id, 'created',
    null, null, null,
    coalesce(p_return_allowed, false),
    case
      when coalesce(p_return_allowed, false) then p_return_days
      else 0
    end,
    coalesce(p_warranty_allowed, false),
    v_actor
  );

  return v_variant_id;
end;
$$;

revoke all on function public.create_stock_variant(text,text,text,text,numeric,numeric,bigint,boolean,integer,boolean)
  from public, anon, authenticated;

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
  v_previous_return_allowed boolean;
  v_previous_return_days integer;
  v_previous_warranty_allowed boolean;
  v_new_return_days integer;
  v_actor uuid;
begin
  v_actor := auth.uid();
  perform public.authorize_variant_policy_write();

  v_origin := nullif(btrim(coalesce(p_origin, '')), '');
  v_quality := nullif(btrim(coalesce(p_quality, '')), '');
  v_identifier := nullif(btrim(coalesce(p_identifier, '')), '');
  v_new_return_days :=
    case when coalesce(p_return_allowed, false) then p_return_days else 0 end;

  select sv.item_id
  into v_item_id
  from public.stock_variants sv
  join public.stock_items si
    on si.id = sv.item_id
   and si.is_fictional = true
  where sv.id = p_variant_id;

  if not found then
    raise exception 'Fictional stock variant not found'
      using errcode = 'P0002';
  end if;

  perform 1
  from public.stock_items si
  where si.id = v_item_id
    and si.is_fictional = true
  for update;

  if not found then
    raise exception 'Fictional stock item not found'
      using errcode = 'P0002';
  end if;

  select sv.is_default,
         sv.return_allowed,
         sv.return_days,
         sv.warranty_allowed
  into v_is_default,
       v_previous_return_allowed,
       v_previous_return_days,
       v_previous_warranty_allowed
  from public.stock_variants sv
  where sv.id = p_variant_id
    and sv.item_id = v_item_id
  for update;

  if not found then
    raise exception 'Fictional stock variant not found'
      using errcode = 'P0002';
  end if;
  if v_origin is null and v_quality is null then
    raise exception 'Enter origin or quality'
      using errcode = '22023';
  end if;
  if char_length(v_origin) > 100
     or char_length(v_quality) > 100
     or char_length(v_identifier) > 150 then
    raise exception 'Variant text is too long'
      using errcode = '22023';
  end if;
  if p_purchase_price is not null
     and (p_purchase_price < 0
          or p_purchase_price > 9999999999.99
          or p_purchase_price <> round(p_purchase_price, 2)) then
    raise exception 'Invalid purchase price'
      using errcode = '22023';
  end if;
  if p_selling_price is not null
     and (p_selling_price < 0
          or p_selling_price > 9999999999.99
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
     and (v_new_return_days is null
          or v_new_return_days < 1
          or v_new_return_days > 3650) then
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
      return_days = v_new_return_days,
      warranty_allowed = coalesce(p_warranty_allowed, false),
      updated_at = timezone('utc', now())
  where id = p_variant_id;

  if v_is_default then
    update public.stock_items
    set primary_identifier = v_identifier,
        selling_price = p_selling_price,
        location_id = p_location_id
    where id = v_item_id
      and is_fictional = true;
  end if;

  if v_previous_return_allowed is distinct from coalesce(p_return_allowed, false)
     or v_previous_return_days is distinct from v_new_return_days
     or v_previous_warranty_allowed is distinct from coalesce(p_warranty_allowed, false)
  then
    insert into public.stock_variant_policy_history (
      variant_id, item_id, action,
      previous_return_allowed, previous_return_days,
      previous_warranty_allowed,
      new_return_allowed, new_return_days, new_warranty_allowed,
      changed_by
    )
    values (
      p_variant_id, v_item_id, 'updated',
      v_previous_return_allowed,
      v_previous_return_days,
      v_previous_warranty_allowed,
      coalesce(p_return_allowed, false),
      v_new_return_days,
      coalesce(p_warranty_allowed, false),
      v_actor
    );
  end if;

  return p_variant_id;
end;
$$;

revoke all on function public.update_stock_variant(bigint,text,text,text,numeric,numeric,bigint,boolean,integer,boolean)
  from public, anon, authenticated;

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
  v_actor uuid;
  v_previous_return_allowed boolean;
  v_previous_return_days integer;
  v_previous_warranty_allowed boolean;
  v_previous_is_active boolean;
begin
  v_actor := auth.uid();
  perform public.authorize_variant_policy_write();

  if p_is_active is null then
    raise exception 'Variant active status is required'
      using errcode = '22023';
  end if;

  select sv.item_id
  into v_item_id
  from public.stock_variants sv
  join public.stock_items si
    on si.id = sv.item_id
   and si.is_fictional = true
  where sv.id = p_variant_id;

  if not found then
    raise exception 'Fictional stock variant not found'
      using errcode = 'P0002';
  end if;

  perform 1
  from public.stock_items si
  where si.id = v_item_id
    and si.is_fictional = true
  for update;

  if not found then
    raise exception 'Fictional stock item not found'
      using errcode = 'P0002';
  end if;

  select sv.quantity,
         sv.is_default,
         sv.is_active,
         sv.return_allowed,
         sv.return_days,
         sv.warranty_allowed
  into v_quantity,
       v_is_default,
       v_previous_is_active,
       v_previous_return_allowed,
       v_previous_return_days,
       v_previous_warranty_allowed
  from public.stock_variants sv
  where sv.id = p_variant_id
    and sv.item_id = v_item_id
  for update;

  if not found then
    raise exception 'Fictional stock variant not found'
      using errcode = 'P0002';
  end if;
  if v_previous_is_active is not distinct from coalesce(p_is_active, false) then
    return p_variant_id;
  end if;
  if v_is_default and coalesce(p_is_active, false) = false then
    raise exception 'The default compatibility variant cannot be deactivated'
      using errcode = '22023';
  end if;
  if coalesce(p_is_active, false) = false then
    if v_quantity > 0 then
      raise exception 'A variant with stock cannot be deactivated'
        using errcode = '22023';
    end if;

    if exists (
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

    if exists (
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

    if exists (
      select 1
      from public.sale_items si
      join public.sales s
        on s.id = si.sale_id
       and s.is_fictional = true
      where si.variant_id = p_variant_id
        and s.status = 'issued'
    ) then
      raise exception 'A variant referenced by an issued sale cannot be deactivated'
        using errcode = '22023';
    end if;
  end if;

  update public.stock_variants
  set is_active = coalesce(p_is_active, false),
      updated_at = timezone('utc', now())
  where id = p_variant_id;

  insert into public.stock_variant_policy_history (
    variant_id, item_id, action,
    previous_return_allowed, previous_return_days,
    previous_warranty_allowed,
    new_return_allowed, new_return_days, new_warranty_allowed,
    changed_by
  )
  values (
    p_variant_id, v_item_id,
    case when coalesce(p_is_active, false) then 'activated' else 'deactivated' end,
    v_previous_return_allowed,
    v_previous_return_days,
    v_previous_warranty_allowed,
    v_previous_return_allowed,
    v_previous_return_days,
    v_previous_warranty_allowed,
    v_actor
  );

  return p_variant_id;
end;
$$;

revoke all on function public.set_stock_variant_active(bigint,boolean)
  from public, anon, authenticated;

create or replace function public.set_default_stock_variant(p_variant_id bigint)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_item_id text;
  v_identifier text;
  v_selling_price numeric(12,2);
  v_location_id bigint;
begin
  perform public.authorize_variant_policy_write();

  select sv.item_id
  into v_item_id
  from public.stock_variants sv
  join public.stock_items si
    on si.id = sv.item_id
   and si.is_fictional = true
  where sv.id = p_variant_id;

  if not found then
    raise exception 'Fictional stock variant not found'
      using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('stock-variant-default:' || v_item_id, 0)
  );

  perform 1
  from public.stock_items si
  where si.id = v_item_id
    and si.is_fictional = true
  for update;

  if not found then
    raise exception 'Fictional stock item not found'
      using errcode = 'P0002';
  end if;

  select sv.identifier, sv.selling_price, sv.location_id
  into v_identifier, v_selling_price, v_location_id
  from public.stock_variants sv
  where sv.id = p_variant_id
    and sv.item_id = v_item_id
    and sv.is_active
  for update;

  if not found then
    raise exception 'Active fictional stock variant not found'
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
  set primary_identifier = v_identifier,
      selling_price = v_selling_price,
      location_id = v_location_id
  where id = v_item_id
    and is_fictional = true;

  return p_variant_id;
end;
$$;

revoke all on function public.set_default_stock_variant(bigint)
  from public, anon, authenticated;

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
  if p_movement_type is null
     or p_movement_type not in ('stock_in', 'stock_out', 'adjustment') then
    raise exception 'Invalid movement type'
      using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity = 0 then
    raise exception 'Quantity must be a non-zero whole number'
      using errcode = '22023';
  end if;

  select sv.item_id
  into v_item_id
  from public.stock_variants sv
  join public.stock_items si
    on si.id = sv.item_id
   and si.is_fictional = true
  where sv.id = p_variant_id;

  if not found then
    raise exception 'Fictional stock variant not found'
      using errcode = 'P0002';
  end if;

  perform 1
  from public.stock_items si
  where si.id = v_item_id
    and si.is_fictional = true
  for update;

  if not found then
    raise exception 'Fictional stock item not found'
      using errcode = 'P0002';
  end if;

  select sv.quantity
  into v_current_quantity
  from public.stock_variants sv
  where sv.id = p_variant_id
    and sv.item_id = v_item_id
    and sv.is_active
  for update;

  if not found then
    raise exception 'Active fictional stock variant not found'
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
    item_id, variant_id, movement_type, quantity_delta,
    reason, created_by
  )
  values (
    v_item_id, p_variant_id, p_movement_type, v_delta,
    v_reason, v_user_id
  )
  returning id into v_movement_id;

  return jsonb_build_object(
    'quantity', v_resulting_quantity,
    'base_quantity', (
      select si.quantity
      from public.stock_items si
      where si.id = v_item_id
        and si.is_fictional = true
    ),
    'movement_id', v_movement_id
  );
end;
$$;

revoke all on function public.record_stock_variant_movement(bigint,text,integer,text)
  from public, anon, authenticated;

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
  perform 1
  from public.stock_items si
  where si.id = p_item_id
    and si.is_fictional = true
  for update;

  if not found then
    raise exception 'Fictional stock item not found'
      using errcode = 'P0002';
  end if;

  select sv.id
  into v_variant_id
  from public.stock_variants sv
  join public.stock_items si
    on si.id = sv.item_id
   and si.is_fictional = true
  where sv.item_id = p_item_id
    and sv.is_default
    and sv.is_active
  for update;

  if not found then
    raise exception 'Default fictional stock variant not found'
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
  v_line_subtotal numeric;
  v_subtotal numeric := 0;
  v_discount numeric;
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
     or v_discount > 9999999999.99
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

  -- Lock base items, then variants, in stable order before creating purchase lines.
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

  for v_variant_id in
    select distinct coalesce(
      sv_explicit.id,
      sv_default.id
    )
    from jsonb_array_elements(p_items) item_input(item)
    left join public.stock_variants sv_explicit
      on sv_explicit.id =
        nullif(item_input.item->>'variant_id', '')::bigint
    left join public.stock_variants sv_default
      on sv_default.item_id =
        coalesce(
          sv_explicit.item_id,
          nullif(btrim(item_input.item->>'item_id'), '')
        )
       and sv_default.is_default
    where jsonb_typeof(item_input.item) = 'object'
    order by 1
  loop
    perform 1
    from public.stock_variants sv
    where sv.id = v_variant_id
      and sv.is_active
    for update;
    if not found then
      raise exception 'Active stock variant not found'
        using errcode = 'P0002';
    end if;
  end loop;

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
    if v_line_subtotal > 9999999999.99 then
      raise exception 'Purchase line total exceeds the supported amount'
        using errcode = '22023';
    end if;
    v_subtotal := v_subtotal + v_line_subtotal;
    if v_subtotal > 9999999999.99 then
      raise exception 'Purchase subtotal exceeds the supported amount'
        using errcode = '22023';
    end if;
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
  if v_grand_total > 9999999999.99 then
    raise exception 'Purchase total exceeds the supported amount'
      using errcode = '22023';
  end if;

  update public.purchases
  set subtotal = v_subtotal,
      tax_amount = v_tax_amount,
      grand_total = v_grand_total,
      updated_at = timezone('utc', now())
  where id = v_purchase_id
    and is_fictional = true;

  return v_purchase_id;
end;
$$;

revoke all on function public.create_purchase(bigint,text,numeric,numeric,jsonb,text)
  from public, anon, authenticated;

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
  v_is_default boolean;
  v_unit_price numeric(12,2);
  v_remaining integer;
  v_current_quantity integer;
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

  select pr.status
  into v_purchase_status
  from public.purchases pr
  where pr.id = p_purchase_id
    and pr.is_fictional = true
  for update;

  if not found then
    raise exception 'Fictional purchase not found'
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

  -- All stock writers lock base items before variants; use a stable item order.
  for v_item_id in
    select distinct pi.item_id
    from public.purchase_items pi
    join lateral jsonb_array_elements(p_receipt_items) receipt(item)
      on (receipt.item->>'purchase_item_id')::bigint = pi.id
    where pi.purchase_id = p_purchase_id
    order by pi.item_id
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

  -- Lock affected variants in stable ID order before changing purchase or stock rows.
  for v_variant_id in
    select sv.id
    from public.purchase_items pi
    join lateral jsonb_array_elements(p_receipt_items) receipt(item)
      on (receipt.item->>'purchase_item_id')::bigint = pi.id
    join public.stock_variants sv
      on sv.id = coalesce(
        pi.variant_id,
        (
          select default_sv.id
          from public.stock_variants default_sv
          where default_sv.item_id = pi.item_id
            and default_sv.is_default
          limit 1
        )
      )
    join public.stock_items si
      on si.id = pi.item_id
     and si.is_fictional = true
    where pi.purchase_id = p_purchase_id
    order by sv.id
    for update of sv
  loop
    null;
  end loop;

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
    if not exists (
      select 1
      from public.stock_items si
      where si.id = v_item_id
        and si.is_fictional = true
    ) then
      raise exception 'Fictional stock item not found'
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
      raise exception 'Active fictional stock variant not found'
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

    -- Receiving a non-default variant must update only the variant location.
    if v_is_default then
      update public.stock_items
      set location_id = v_location_id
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
  where id = p_purchase_id
    and is_fictional = true;

  return jsonb_build_object(
    'receipt_id', v_receipt_id,
    'duplicate', false
  );
end;
$$;

revoke all on function public.receive_goods(bigint,jsonb,text,text)
  from public, anon, authenticated;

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
  v_variant_identifier text;
  v_origin text;
  v_quality text;
  v_selling_price numeric(12,2);
  v_return_allowed boolean;
  v_return_days integer;
  v_warranty_allowed boolean;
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

  select s.status,
         s.customer_id,
         s.discount_amount,
         s.issue_idempotency_key
  into v_status,
       v_customer_id,
       v_discount,
       v_existing_key
  from public.sales s
  where s.id = p_sale_id
    and s.is_fictional = true
  for update;

  if not found then
    raise exception 'Fictional sale not found'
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
      raise exception 'Active fictional customer not found'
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

  -- Acquire every base item before any variant row, always in item ID order.
  for v_item_id in
    select distinct si.item_id
    from public.sale_items si
    where si.sale_id = p_sale_id
    order by si.item_id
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

  -- Lock all affected variants in stable ID order before stock validation.
  for v_variant_id in
    select distinct coalesce(
      si.variant_id,
      (
        select sv_default.id
        from public.stock_variants sv_default
        where sv_default.item_id = si.item_id
          and sv_default.is_default
        limit 1
      )
    )
    from public.sale_items si
    where si.sale_id = p_sale_id
    order by 1
  loop
    select sv.quantity, sv.item_id
    into v_current_quantity, v_item_id
    from public.stock_variants sv
    join public.stock_items si
      on si.id = sv.item_id
     and si.is_fictional = true
    where sv.id = v_variant_id
      and sv.is_active
    for update;

    if not found then
      raise exception 'Active fictional stock variant not found'
        using errcode = 'P0002';
    end if;

    select sum(sale_line.quantity)::bigint
    into v_required_quantity
    from public.sale_items sale_line
    where sale_line.sale_id = p_sale_id
      and coalesce(
        sale_line.variant_id,
        (
          select sv_default.id
          from public.stock_variants sv_default
          where sv_default.item_id = sale_line.item_id
            and sv_default.is_default
          limit 1
        )
      ) = v_variant_id;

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
        and sv.is_default
        and sv.is_active;
    else
      v_variant_id := v_line.variant_id;
    end if;

    select si.name,
           sv.identifier,
           sv.origin,
           sv.quality,
           sv.selling_price,
           sv.return_allowed,
           sv.return_days,
           sv.warranty_allowed
    into v_item_name,
         v_variant_identifier,
         v_origin,
         v_quality,
         v_selling_price,
         v_return_allowed,
         v_return_days,
         v_warranty_allowed
    from public.stock_items si
    join public.stock_variants sv
      on sv.id = v_variant_id
     and sv.item_id = si.id
    where si.id = v_line.item_id
      and si.is_fictional = true
      and sv.is_active;

    if not found then
      raise exception 'Fictional stock item or active variant not found'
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
        item_identifier_snapshot = v_variant_identifier,
        origin_snapshot = v_origin,
        quality_snapshot = v_quality,
        unit_selling_price = v_selling_price,
        line_total = v_line_total,
        variant_id = v_variant_id,
        return_allowed_snapshot = v_return_allowed,
        return_days_snapshot =
          case when v_return_allowed then v_return_days else 0 end,
        warranty_allowed_snapshot = v_warranty_allowed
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
    select
      coalesce(
        si.variant_id,
        (
          select sv_default.id
          from public.stock_variants sv_default
          where sv_default.item_id = si.item_id
            and sv_default.is_default
          limit 1
        )
      ) as variant_id,
      si.item_id,
      sum(si.quantity)::bigint as required_quantity
    from public.sale_items si
    where si.sale_id = p_sale_id
    group by
      coalesce(
        si.variant_id,
        (
          select sv_default.id
          from public.stock_variants sv_default
          where sv_default.item_id = si.item_id
            and sv_default.is_default
          limit 1
        )
      ),
      si.item_id
    order by
      coalesce(
        si.variant_id,
        (
          select sv_default.id
          from public.stock_variants sv_default
          where sv_default.item_id = si.item_id
            and sv_default.is_default
          limit 1
        )
      )
  loop
    v_variant_id := v_variant.variant_id;
    v_item_id := v_variant.item_id;

    if v_variant_id is null then
      select sv.id
      into v_variant_id
      from public.stock_variants sv
      where sv.item_id = v_item_id
        and sv.is_default
        and sv.is_active;
    end if;

    select sv.quantity
    into v_current_quantity
    from public.stock_variants sv
    join public.stock_items si
      on si.id = sv.item_id
     and si.is_fictional = true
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
      item_id, variant_id, movement_type, quantity_delta,
      reason, created_by, sale_id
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
  where id = p_sale_id
    and is_fictional = true;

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
  v_variant_active boolean;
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
    raise exception 'Fictional sale not found'
      using errcode = 'P0002';
  end if;
  if v_status <> 'issued' then
    raise exception 'Only issued sales can be cancelled'
      using errcode = '22023';
  end if;

  for v_item_id in
    select distinct si.item_id
    from public.sale_items si
    where si.sale_id = p_sale_id
    order by si.item_id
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

  if exists (
    select 1
    from (
      select
        coalesce(
          si.variant_id,
          (
            select sv_default.id
            from public.stock_variants sv_default
            where sv_default.item_id = si.item_id
              and sv_default.is_default
            limit 1
          )
        ) as variant_id,
        si.item_id,
        sum(si.quantity)::bigint as quantity
      from public.sale_items si
      where si.sale_id = p_sale_id
      group by
        coalesce(
          si.variant_id,
          (
            select sv_default.id
            from public.stock_variants sv_default
            where sv_default.item_id = si.item_id
              and sv_default.is_default
            limit 1
          )
        ),
        si.item_id
    ) sale_parts
    full join (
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
    where sale_parts.item_id is null
       or movements.item_id is null
       or coalesce(movements.movement_count, 0) <> 1
       or coalesce(movements.quantity_delta, 0) <> -sale_parts.quantity
  ) then
    raise exception 'Sale stock movement history is incomplete'
      using errcode = '22023';
  end if;

  for v_variant_id in
    select distinct coalesce(
      sm.variant_id,
      (
        select sv_default.id
        from public.stock_variants sv_default
        where sv_default.item_id = sm.item_id
          and sv_default.is_default
        limit 1
      )
    )
    from public.stock_movements sm
    where sm.sale_id = p_sale_id
      and sm.movement_type = 'stock_out'
    order by 1
  loop
    select sv.is_active
    into v_variant_active
    from public.stock_variants sv
    where sv.id = v_variant_id
    for update;
    if not found then
      raise exception 'Fictional stock variant not found'
        using errcode = 'P0002';
    end if;
    if not v_variant_active then
      raise exception 'Cannot cancel sale while a referenced stock variant is inactive; reactivate it first'
        using errcode = '22023';
    end if;
  end loop;

  for v_movement in
    select sm.id, sm.item_id, sm.variant_id, sm.quantity_delta
    from public.stock_movements sm
    where sm.sale_id = p_sale_id
      and sm.movement_type = 'stock_out'
    order by coalesce(sm.variant_id, 0), sm.item_id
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
        and sv.is_default
        and sv.is_active;
    end if;

    select sv.quantity
    into v_current_quantity
    from public.stock_variants sv
    join public.stock_items si
      on si.id = sv.item_id
     and si.is_fictional = true
    where sv.id = v_variant_id
      and sv.item_id = v_item_id
    for update;

    if not found then
      raise exception 'Fictional stock variant not found'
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
  where id = p_sale_id
    and is_fictional = true;

  return p_sale_id;
end;
$$;

revoke all on function public.cancel_sale(bigint)
  from public, anon, authenticated;

-- Restore application access only after all Increment 19 lock paths and
-- integrity checks are installed. Keep grants atomic and fail closed.
-- The migration runner must use a transaction or stop on the first error;
-- never continue to this block after an earlier statement fails.
do $$
begin
  if exists (
    select 1
    from public.sale_items si
    where (
      si.return_allowed_snapshot is null
      or si.return_days_snapshot is null
      or si.warranty_allowed_snapshot is null
    )
      and exists (
        select 1
        from public.sales s
        where s.id = si.sale_id
          and s.status in ('issued', 'cancelled')
      )
  ) then
    raise exception 'Increment 19: issued sale line policy snapshot is missing';
  end if;

  if exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and indexname = 'stock_movements_sale_item_out_unique_idx'
  ) then
    raise exception 'Increment 19: legacy base-item stock movement index remains';
  end if;

  if exists (
    with expected_tables(table_name) as (
      values
        ('stock_items'),
        ('stock_variants'),
        ('stock_movements'),
        ('purchase_items'),
        ('sale_items'),
        ('purchases'),
        ('goods_receipts'),
        ('goods_receipt_items'),
        ('sales')
    )
    select 1
    from expected_tables e
    left join pg_class c
      on c.relname = e.table_name
     and c.relnamespace = 'public'::regnamespace
    left join pg_trigger t
      on t.tgrelid = c.oid
     and t.tgname = 'stock_write_migration_gate'
     and not t.tgisinternal
    where c.oid is null
       or t.oid is null
       or t.tgenabled <> 'O'
       or t.tgtype <> 62
       or t.tgfoid <> 'public.enforce_stock_variant_migration_gate()'::regprocedure
  ) then
    raise exception 'Increment 19: stock-write migration gate is incomplete';
  end if;

  execute 'drop trigger stock_write_migration_gate on public.stock_items';
  execute 'drop trigger stock_write_migration_gate on public.stock_variants';
  execute 'drop trigger stock_write_migration_gate on public.stock_movements';
  execute 'drop trigger stock_write_migration_gate on public.purchase_items';
  execute 'drop trigger stock_write_migration_gate on public.sale_items';
  execute 'drop trigger stock_write_migration_gate on public.purchases';
  execute 'drop trigger stock_write_migration_gate on public.goods_receipts';
  execute 'drop trigger stock_write_migration_gate on public.goods_receipt_items';
  execute 'drop trigger stock_write_migration_gate on public.sales';
  execute 'drop function public.enforce_stock_variant_migration_gate()';
  execute 'drop table public.stock_variant_migration_gate';

  execute 'grant execute on function public.create_purchase(bigint,text,numeric,numeric,jsonb,text) to authenticated';
  execute 'grant execute on function public.create_sale_draft(bigint,numeric,jsonb) to authenticated';
  execute 'grant execute on function public.edit_sale_draft(bigint,bigint,numeric,jsonb) to authenticated';
  execute 'grant execute on function public.cancel_purchase(bigint) to authenticated';
  execute 'grant execute on function public.mark_purchase_ordered(bigint) to authenticated';
  execute 'grant execute on function public.create_stock_variant(text,text,text,text,numeric,numeric,bigint,boolean,integer,boolean) to authenticated';
  execute 'grant execute on function public.update_stock_variant(bigint,text,text,text,numeric,numeric,bigint,boolean,integer,boolean) to authenticated';
  execute 'grant execute on function public.set_stock_variant_active(bigint,boolean) to authenticated';
  execute 'grant execute on function public.set_default_stock_variant(bigint) to authenticated';
  execute 'grant execute on function public.record_stock_variant_movement(bigint,text,integer,text) to authenticated';
  execute 'grant execute on function public.record_stock_movement(text,text,integer,text) to authenticated';
  execute 'grant execute on function public.receive_goods(bigint,jsonb,text,text) to authenticated';
  execute 'grant execute on function public.issue_sale(bigint,text) to authenticated';
  execute 'grant execute on function public.cancel_sale(bigint) to authenticated';
end;
$$;
