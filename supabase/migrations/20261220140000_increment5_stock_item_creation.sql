-- Increment 5: Part Identification
-- Extends the existing stock item record without changing existing inventory.

alter table public.stock_items
  add column primary_identifier text,
  add column notes text,
  add constraint stock_items_notes_max_length
    check (notes is null or char_length(notes) <= 500);

create index stock_items_primary_identifier_lower_idx
  on public.stock_items (lower(primary_identifier))
  where primary_identifier is not null;

create function public.create_stock_item(
  p_name text,
  p_primary_identifier text,
  p_notes text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_user_id uuid;
  v_role text;
  v_name text;
  v_primary_identifier text;
  v_notes text;
  v_duplicate_identifier_exists boolean := false;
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
    raise exception 'Not authorized to create stock items'
      using errcode = '42501';
  end if;

  v_name := btrim(p_name);
  if v_name is null or v_name = '' then
    raise exception 'A part name is required'
      using errcode = '22023';
  end if;

  v_primary_identifier := nullif(btrim(p_primary_identifier), '');
  v_notes := nullif(btrim(p_notes), '');

  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Notes must be 500 characters or fewer'
      using errcode = '22023';
  end if;

  if v_primary_identifier is not null then
    select exists (
      select 1
      from public.stock_items si
      where lower(si.primary_identifier) = lower(v_primary_identifier)
    )
    into v_duplicate_identifier_exists;
  end if;

  insert into public.stock_items (
    id,
    name,
    quantity,
    is_fictional,
    primary_identifier,
    notes
  )
  values (
    pg_catalog.gen_random_uuid()::text,
    v_name,
    0,
    true,
    v_primary_identifier,
    v_notes
  );

  return v_duplicate_identifier_exists;
end;
$$;

revoke all on function public.create_stock_item(text, text, text)
  from public, anon, authenticated;
grant execute on function public.create_stock_item(text, text, text)
  to authenticated;
