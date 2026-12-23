-- Increment 6: Godown Location
-- Adds controlled demo locations and a single optional location per stock item.

create table public.godown_locations (
  id bigint generated always as identity primary key,
  label text not null
    check (length(btrim(label)) > 0 and char_length(label) <= 100),
  area text
    check (area is null or char_length(area) <= 100),
  rack text
    check (rack is null or char_length(rack) <= 100),
  shelf text
    check (shelf is null or char_length(shelf) <= 100),
  bin_box text
    check (bin_box is null or char_length(bin_box) <= 100),
  is_fictional boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.stock_items
  add column location_id bigint
  references public.godown_locations (id)
  on delete restrict;

create index stock_items_location_id_idx
  on public.stock_items (location_id);

create index godown_locations_label_lower_idx
  on public.godown_locations (lower(btrim(label)));

alter table public.godown_locations enable row level security;

create policy "Provisioned users can read godown locations"
on public.godown_locations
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

revoke all on table public.godown_locations from anon, authenticated;
grant select on table public.godown_locations to authenticated;

create or replace function public.create_godown_location(
  p_label text,
  p_area text,
  p_rack text,
  p_shelf text,
  p_bin_box text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_label text;
  v_area text;
  v_rack text;
  v_shelf text;
  v_bin_box text;
  v_location_id bigint;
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
    raise exception 'Not authorized to create godown locations'
      using errcode = '42501';
  end if;

  v_label := btrim(p_label);
  v_area := nullif(btrim(p_area), '');
  v_rack := nullif(btrim(p_rack), '');
  v_shelf := nullif(btrim(p_shelf), '');
  v_bin_box := nullif(btrim(p_bin_box), '');

  if v_label is null or v_label = '' then
    raise exception 'A location label is required'
      using errcode = '22023';
  end if;

  if char_length(v_label) > 100
     or (v_area is not null and char_length(v_area) > 100)
     or (v_rack is not null and char_length(v_rack) > 100)
     or (v_shelf is not null and char_length(v_shelf) > 100)
     or (v_bin_box is not null and char_length(v_bin_box) > 100) then
    raise exception 'Location fields must be 100 characters or fewer'
      using errcode = '22023';
  end if;

  insert into public.godown_locations (
    label,
    area,
    rack,
    shelf,
    bin_box,
    is_fictional
  )
  values (
    v_label,
    v_area,
    v_rack,
    v_shelf,
    v_bin_box,
    true
  )
  returning id into v_location_id;

  return jsonb_build_object(
    'location_id', v_location_id,
    'duplicate_locations',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', gl.id,
            'label', gl.label,
            'area', gl.area,
            'rack', gl.rack,
            'shelf', gl.shelf,
            'bin_box', gl.bin_box
          )
          order by lower(gl.label), gl.id
        )
        from public.godown_locations gl
        where lower(btrim(gl.label)) = lower(v_label)
      ),
      '[]'::jsonb
    )
  );
end;
$$;

create or replace function public.edit_godown_location(
  p_location_id bigint,
  p_label text,
  p_area text,
  p_rack text,
  p_shelf text,
  p_bin_box text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_label text;
  v_area text;
  v_rack text;
  v_shelf text;
  v_bin_box text;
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
    raise exception 'Not authorized to edit godown locations'
      using errcode = '42501';
  end if;

  v_label := btrim(p_label);
  v_area := nullif(btrim(p_area), '');
  v_rack := nullif(btrim(p_rack), '');
  v_shelf := nullif(btrim(p_shelf), '');
  v_bin_box := nullif(btrim(p_bin_box), '');

  if v_label is null or v_label = '' then
    raise exception 'A location label is required'
      using errcode = '22023';
  end if;

  if char_length(v_label) > 100
     or (v_area is not null and char_length(v_area) > 100)
     or (v_rack is not null and char_length(v_rack) > 100)
     or (v_shelf is not null and char_length(v_shelf) > 100)
     or (v_bin_box is not null and char_length(v_bin_box) > 100) then
    raise exception 'Location fields must be 100 characters or fewer'
      using errcode = '22023';
  end if;

  update public.godown_locations
  set
    label = v_label,
    area = v_area,
    rack = v_rack,
    shelf = v_shelf,
    bin_box = v_bin_box,
    updated_at = timezone('utc', now())
  where id = p_location_id;

  if not found then
    raise exception 'Godown location not found'
      using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'location_id', p_location_id,
    'duplicate_locations',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', gl.id,
            'label', gl.label,
            'area', gl.area,
            'rack', gl.rack,
            'shelf', gl.shelf,
            'bin_box', gl.bin_box
          )
          order by lower(gl.label), gl.id
        )
        from public.godown_locations gl
        where gl.id <> p_location_id
          and lower(btrim(gl.label)) = lower(v_label)
      ),
      '[]'::jsonb
    )
  );
end;
$$;

create or replace function public.assign_stock_item_location(
  p_item_id text,
  p_location_id bigint
)
returns jsonb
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
    raise exception 'Not authorized to assign godown locations'
      using errcode = '42501';
  end if;

  if p_location_id is not null then
    if not exists (
      select 1
      from public.godown_locations gl
      where gl.id = p_location_id
        and gl.is_fictional = true
    ) then
      raise exception 'Godown location not found'
        using errcode = 'P0002';
    end if;
  end if;

  update public.stock_items
  set location_id = p_location_id
  where id = p_item_id
    and is_fictional = true;

  if not found then
    raise exception 'Stock item not found'
      using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'item_id', p_item_id,
    'location_id', p_location_id
  );
end;
$$;

revoke all on function public.create_godown_location(text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.create_godown_location(text, text, text, text, text)
  to authenticated;

revoke all on function public.edit_godown_location(bigint, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.edit_godown_location(bigint, text, text, text, text, text)
  to authenticated;

revoke all on function public.assign_stock_item_location(text, bigint)
  from public, anon, authenticated;
grant execute on function public.assign_stock_item_location(text, bigint)
  to authenticated;
