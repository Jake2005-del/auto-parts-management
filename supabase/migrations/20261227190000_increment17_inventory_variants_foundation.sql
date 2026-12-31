-- Increment 17: Inventory Variants database foundation.
-- Keeps stock_items as the base part record and adds variant records plus
-- additive variant references for existing and future inventory workflows.

create table public.stock_variants (
  id bigint generated always as identity primary key,
  item_id text not null references public.stock_items (id) on delete restrict,
  origin text
    check (origin is null or (char_length(btrim(origin)) between 1 and 100)),
  quality text
    check (quality is null or (char_length(btrim(quality)) between 1 and 100)),
  identifier text
    check (identifier is null or char_length(btrim(identifier)) <= 150),
  quantity integer not null default 0 check (quantity >= 0),
  purchase_price numeric(12,2)
    check (purchase_price is null or purchase_price >= 0),
  selling_price numeric(12,2)
    check (selling_price is null or selling_price >= 0),
  location_id bigint references public.godown_locations (id) on delete restrict,
  is_active boolean not null default true,
  is_default boolean not null default false,
  return_allowed boolean not null default false,
  return_days integer not null default 0
    check (return_days >= 0 and return_days <= 3650),
  constraint stock_variants_return_window_check
    check (not return_allowed or return_days >= 1),
  warranty_allowed boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (
    (origin is not null and char_length(btrim(origin)) > 0)
    or
    (quality is not null and char_length(btrim(quality)) > 0)
  ),
  constraint stock_variants_default_active_check
    check (not is_default or is_active)
);

create unique index stock_variants_one_default_per_item_idx
  on public.stock_variants (item_id)
  where is_default;

create unique index stock_variants_active_origin_quality_unique_idx
  on public.stock_variants (
    item_id,
    coalesce(lower(regexp_replace(btrim(origin), '\s+', ' ', 'g')), ''),
    coalesce(lower(regexp_replace(btrim(quality), '\s+', ' ', 'g')), '')
  )
  where is_active;

create index stock_variants_item_active_idx
  on public.stock_variants (item_id, is_active);

create index stock_variants_identifier_lower_idx
  on public.stock_variants (lower(btrim(identifier)))
  where identifier is not null;

create index stock_variants_location_id_idx
  on public.stock_variants (location_id);

-- Backfill one explicit default variant for each existing base part.
-- Existing purchase-price history is not stored on stock_items, so preserve it
-- as unknown (NULL). Quantity, selling price and location are copied exactly
-- from the existing base record.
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
select
  si.id,
  'Unspecified',
  si.primary_identifier,
  si.quantity,
  null,
  si.selling_price,
  si.location_id,
  true,
  true,
  false,
  0,
  false
from public.stock_items si;

-- Additive variant references preserve old records while allowing current
-- RPCs that do not yet supply a variant to continue inserting NULL references.
alter table public.purchase_items
  add column variant_id bigint
  references public.stock_variants (id) on delete restrict;

alter table public.sale_items
  add column variant_id bigint
  references public.stock_variants (id) on delete restrict;

alter table public.stock_movements
  add column variant_id bigint
  references public.stock_variants (id) on delete restrict;

create index purchase_items_variant_id_idx
  on public.purchase_items (variant_id);

create index sale_items_variant_id_idx
  on public.sale_items (variant_id);

create index stock_movements_variant_id_idx
  on public.stock_movements (variant_id);

-- Backfill existing line and movement history to each item's default variant.
update public.purchase_items pi
set variant_id = sv.id
from public.stock_variants sv
where sv.item_id = pi.item_id
  and sv.is_default;

update public.sale_items si
set variant_id = sv.id
from public.stock_variants sv
where sv.item_id = si.item_id
  and sv.is_default;

update public.stock_movements sm
set variant_id = sv.id
from public.stock_variants sv
where sv.item_id = sm.item_id
  and sv.is_default;

create or replace function public.ensure_stock_variant_item_match()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_default_variant_id bigint;
begin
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

  if not exists (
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

revoke all on function public.ensure_stock_variant_item_match() from public, anon, authenticated;

create trigger purchase_items_variant_item_match
before insert or update of item_id, variant_id
on public.purchase_items
for each row
execute function public.ensure_stock_variant_item_match();

create trigger sale_items_variant_item_match
before insert or update of item_id, variant_id
on public.sale_items
for each row
execute function public.ensure_stock_variant_item_match();

create trigger stock_movements_variant_item_match
before insert or update of item_id, variant_id
on public.stock_movements
for each row
execute function public.ensure_stock_variant_item_match();

-- Existing base-part RPCs continue to work and keep the default variant
-- quantity/selling-price/location in step with the base part. A trigger on
-- stock_items insert also creates a default variant for newly created parts.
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
    quantity = new.quantity,
    selling_price = new.selling_price,
    location_id = new.location_id,
    identifier = case
      when identifier is null or identifier = old.primary_identifier
      then new.primary_identifier
      else identifier
    end,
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

create trigger stock_items_default_variant_insert
after insert on public.stock_items
for each row
execute function public.sync_default_stock_variant();

create trigger stock_items_default_variant_sync
after update of quantity, primary_identifier, selling_price, location_id
on public.stock_items
for each row
execute function public.sync_default_stock_variant();

alter table public.stock_variants enable row level security;

create policy "Provisioned users can read stock variants"
on public.stock_variants
for select
to authenticated
using (
  exists (
    select 1
    from public.app_profiles p
    where p.user_id = auth.uid()
      and p.role in (
        'owner',
        'manager',
        'counter_staff',
        'warehouse_godown_staff'
      )
  )
);

revoke all on table public.stock_variants from public, anon, authenticated;
grant select on table public.stock_variants to authenticated;
revoke all on sequence public.stock_variants_id_seq from public, anon, authenticated;

comment on table public.stock_variants is
  'Inventory variants for base stock_items. One default variant is maintained for legacy/base-part workflows.';

comment on column public.stock_variants.origin is
  'Normalized for duplicate checks and intended to record origin such as local or imported.';

comment on column public.stock_variants.quality is
  'Normalized for duplicate checks and intended to record quality or grade.';

comment on column public.stock_variants.identifier is
  'Variant-specific identifier or cross-reference; may differ from stock_items.primary_identifier.';

comment on column public.stock_variants.quantity is
  'Variant quantity on hand. Existing variants are initialized from stock_items.quantity.';

comment on column public.stock_variants.purchase_price is
  'Variant purchase price. Existing default variants use NULL because stock_items has no purchase-price history.';

comment on column public.stock_variants.selling_price is
  'Variant selling price. Existing variants preserve stock_items.selling_price.';

comment on column public.stock_variants.location_id is
  'Variant storage location. Existing variants preserve stock_items.location_id.';

comment on column public.stock_variants.is_active is
  'Controls whether the variant is active; duplicate active origin/quality combinations are rejected.';

comment on column public.stock_variants.is_default is
  'Marks the compatibility default variant mapped to legacy stock-item workflows.';

comment on column public.stock_variants.return_allowed is
  'Whether the variant is eligible for configured returns.';

comment on column public.stock_variants.return_days is
  'Configurable return window in days; 0 means no/zero-day window.';

comment on column public.stock_variants.warranty_allowed is
  'Whether the variant is covered by warranty. No warranty-expiry date is modeled.';

comment on column public.purchase_items.variant_id is
  'Additive reference to the stock variant; existing records point to the compatibility default variant.';

comment on column public.sale_items.variant_id is
  'Additive reference to the stock variant; invoice/sale snapshots remain unchanged.';

comment on column public.stock_movements.variant_id is
  'Additive reference to the stock variant; movement history remains preserved.';

-- Migration assertions guard against an incomplete backfill.
do $$
begin
  if exists (
    select 1
    from public.stock_items si
    where not exists (
      select 1
      from public.stock_variants sv
      where sv.item_id = si.id
        and sv.is_default
    )
  ) then
    raise exception 'Inventory variants: existing stock item has no default variant';
  end if;

  if exists (
    select 1 from public.purchase_items pi where pi.variant_id is null
  ) then
    raise exception 'Inventory variants: existing purchase item was not backfilled';
  end if;

  if exists (
    select 1 from public.sale_items si where si.variant_id is null
  ) then
    raise exception 'Inventory variants: existing sale item was not backfilled';
  end if;

  if exists (
    select 1 from public.stock_movements sm where sm.variant_id is null
  ) then
    raise exception 'Inventory variants: existing stock movement was not backfilled';
  end if;
end
$$;
