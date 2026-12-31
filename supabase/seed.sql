-- Fictional portfolio-demo stock only. Do not replace with live shop records.
insert into public.stock_items (id, name, quantity, is_fictional)
values
  ('demo-brake-pads', 'Fictional Brake Pads', 24, true),
  ('demo-oil-filter', 'Fictional Oil Filter', 40, true),
  ('demo-spark-plug', 'Fictional Spark Plug', 72, true),
  ('demo-air-filter', 'Fictional Air Filter', 18, true)
on conflict (id) do nothing;

-- Fictional portfolio-demo customers and suppliers for Phase 2.
-- Existing customer/supplier records are preserved; reruns add only missing
-- fictional seed records by matching fictional names.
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
select
  seed.name,
  seed.phone,
  seed.alternate_phone,
  seed.address,
  seed.city,
  seed.notes,
  seed.status,
  seed.is_fictional
from (
  values
    ('Fictional Lahore Auto Trader', '0300-0000001', null::text, 'Fictional Market Road', 'Lahore', 'Demo customer record.', 'active', true),
    ('Fictional Punjab Parts Buyer', '0300-0000002', null::text, 'Fictional Wholesale Lane', 'Faisalabad', 'Demo customer record.', 'active', true)
) as seed(name, phone, alternate_phone, address, city, notes, status, is_fictional)
where not exists (
  select 1
  from public.customers existing
  where existing.is_fictional = true
    and lower(btrim(existing.name)) = lower(btrim(seed.name))
);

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
select
  seed.name,
  seed.contact_person,
  seed.phone,
  seed.alternate_phone,
  seed.address,
  seed.city,
  seed.notes,
  seed.status,
  seed.is_fictional
from (
  values
    ('Fictional Allied Auto Supply', 'Fictional Supplier Contact', '0311-0000001', null::text, 'Fictional Import Road', 'Lahore', 'Demo supplier record.', 'active', true),
    ('Fictional Prime Spare Parts', 'Fictional Sales Representative', '0311-0000002', null::text, 'Fictional Industrial Area', 'Karachi', 'Demo supplier record.', 'active', true)
) as seed(name, contact_person, phone, alternate_phone, address, city, notes, status, is_fictional)
where not exists (
  select 1
  from public.suppliers existing
  where existing.is_fictional = true
    and lower(btrim(existing.name)) = lower(btrim(seed.name))
);
