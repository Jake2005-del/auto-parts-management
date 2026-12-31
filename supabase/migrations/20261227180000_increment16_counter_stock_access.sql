-- Increment 16: Restrict part maintenance to Owners and stock movements to
-- Owners or explicitly authorized Managers. Counter Staff retain read-only access.

do $$
declare
  v_function record;
  v_function_oid oid;
  v_definition text;
  v_rewritten_definition text;
  v_role_predicate constant text := 'v_role not in (''owner'', ''counter_staff'')';
  v_occurrences integer;
begin
  for v_function in
    select expected.function_name, expected.signature
    from (values
      (
        'create_stock_item',
        'public.create_stock_item(text,text,text,numeric)'
      ),
      (
        'edit_stock_item',
        'public.edit_stock_item(text,text,text,text,numeric)'
      ),
      (
        'record_stock_movement',
        'public.record_stock_movement(text,text,integer,text)'
      )
    ) as expected(function_name, signature)
  loop
    v_function_oid := to_regprocedure(v_function.signature)::oid;
    if v_function_oid is null then
      raise exception 'Increment 16 expected RPC % to exist', v_function.signature;
    end if;

    v_definition := pg_get_functiondef(v_function_oid);
    v_occurrences :=
      (
        char_length(v_definition)
        - char_length(replace(v_definition, v_role_predicate, ''))
      ) / char_length(v_role_predicate);
    if v_occurrences <> 1 then
      raise exception
        'Increment 16 expected exactly one Counter Staff role predicate in %, found %',
        v_function.signature,
        v_occurrences;
    end if;

    v_rewritten_definition := replace(
      v_definition,
      v_role_predicate,
      'v_role <> ''owner'''
    );

    if v_function.function_name = 'record_stock_movement'
       and position(
         'public.has_permission(''manage_stock_corrections'')'
         in v_rewritten_definition
       ) = 0 then
      raise exception
        'Increment 16 could not verify Manager stock-correction permission in %',
        v_function.signature;
    end if;

    execute v_rewritten_definition;

    if position(
      v_role_predicate in pg_get_functiondef(v_function_oid)
    ) > 0 then
      raise exception
        'Increment 16 left Counter Staff access in %',
        v_function.signature;
    end if;
  end loop;
end
$$;
