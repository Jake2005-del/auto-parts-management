-- Fictional portfolio-demo stock only. Do not replace with live shop records.
insert into public.stock_items (id, name, quantity, is_fictional)
values
  ('demo-brake-pads', 'Fictional Brake Pads', 24, true),
  ('demo-oil-filter', 'Fictional Oil Filter', 40, true),
  ('demo-spark-plug', 'Fictional Spark Plug', 72, true),
  ('demo-air-filter', 'Fictional Air Filter', 18, true)
on conflict (id) do update
set name = excluded.name,
    is_fictional = excluded.is_fictional;
