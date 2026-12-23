-- Increment 7: secure editing for approved fictional part-identification fields.
-- Duplicate primary identifiers remain allowed; this function reports informational status only.
-- Duplicate status is calculated when this RPC executes. Concurrent edits are not serialized
-- and no uniqueness guarantee exists.

create or replace function public.edit_stock_item(
  p_item_id text,
  p_name text,
  p_primary_identifier text,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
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
    raise exception 'Not authorized to edit parts'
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
      where si.id <> p_item_id
        and si.is_fictional = true
        and lower(si.primary_identifier) = lower(v_primary_identifier)
    )
    into v_duplicate_identifier_exists;
  end if;

  update public.stock_items
  set
    name = v_name,
    primary_identifier = v_primary_identifier,
    notes = v_notes
  where id = p_item_id
    and is_fictional = true;

  if not found then
    raise exception 'Fictional stock item not found'
      using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'item_id', p_item_id,
    'duplicate_identifier_exists', v_duplicate_identifier_exists
  );
end;
$$;

revoke all on function public.edit_stock_item(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.edit_stock_item(text, text, text, text)
  to authenticated;
