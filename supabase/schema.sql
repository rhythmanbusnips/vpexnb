-- SmartBin IoT Smart Waste Management — Supabase Postgres Schema
-- Run this in your Supabase SQL Editor to enable cloud persistence & Realtime sync.

create table if not exists public.bins (
  id text primary key,
  device_id text not null,
  road_node_id text not null,
  location text not null,
  zone text not null,
  waste_type text not null default 'Mixed Municipal',
  x double precision not null,
  y double precision not null,
  lat double precision not null,
  lng double precision not null,
  capacity_kg integer not null default 120,
  bin_height_cm double precision not null default 100,
  fill_pct double precision not null default 0,
  distance_cm double precision not null default 100,
  base_fill_rate_per_hour double precision not null default 3.5,
  battery_pct integer not null default 95,
  rssi integer not null default -55,
  temp_c double precision not null default 25.5,
  sensor_source text not null default 'virtual-esp32',
  wokwi_last_seen timestamptz,
  last_updated timestamptz not null default now(),
  last_collected_at timestamptz not null default now()
);

create table if not exists public.bin_readings (
  id bigserial primary key,
  bin_id text not null references public.bins(id) on delete cascade,
  fill_pct double precision not null,
  distance_cm double precision not null,
  rssi integer,
  temp_c double precision,
  source text not null default 'wokwi-live',
  raw_serial text,
  recorded_at timestamptz not null default now()
);

create index if not exists idx_bin_readings_bin_time
  on public.bin_readings (bin_id, recorded_at desc);

create table if not exists public.alerts (
  id text primary key,
  bin_id text not null references public.bins(id) on delete cascade,
  location text not null,
  zone text not null,
  fill_pct double precision not null,
  status text not null,
  status_label text not null,
  severity text not null,
  message text not null,
  acknowledged boolean not null default false,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.collection_runs (
  id text primary key,
  truck_id text not null,
  zone text not null,
  bins_collected integer not null,
  bin_ids text[] not null default '{}',
  load_kg integer not null,
  distance_km double precision not null,
  distance_saved_km double precision not null,
  fuel_saved_l double precision not null,
  co2_saved_kg double precision not null,
  duration_min integer not null,
  completed_at timestamptz not null default now()
);

create table if not exists public.trucks (
  id text primary key,
  name text not null,
  driver text not null,
  capacity_kg integer not null default 1500,
  status text not null default 'ready',
  next_run text not null default '4:30 PM',
  x double precision not null,
  y double precision not null,
  heading_deg double precision not null default 0
);

-- Enable Row Level Security & explicit Data API read grants
alter table public.bins enable row level security;
alter table public.bin_readings enable row level security;
alter table public.alerts enable row level security;
alter table public.collection_runs enable row level security;
alter table public.trucks enable row level security;

grant usage on schema public to anon, authenticated, service_role;
grant select on public.bins, public.bin_readings, public.alerts, public.collection_runs, public.trucks to anon, authenticated;
grant all privileges on table public.bins, public.bin_readings, public.alerts, public.collection_runs, public.trucks to service_role;
grant usage, select on sequence public.bin_readings_id_seq to service_role;

drop policy if exists "Public read bins" on public.bins;
create policy "Public read bins" on public.bins for select to anon, authenticated using (true);

drop policy if exists "Public read bin_readings" on public.bin_readings;
create policy "Public read bin_readings" on public.bin_readings for select to anon, authenticated using (true);

drop policy if exists "Public read alerts" on public.alerts;
create policy "Public read alerts" on public.alerts for select to anon, authenticated using (true);

drop policy if exists "Public read collection_runs" on public.collection_runs;
create policy "Public read collection_runs" on public.collection_runs for select to anon, authenticated using (true);

drop policy if exists "Public read trucks" on public.trucks;
create policy "Public read trucks" on public.trucks for select to anon, authenticated using (true);

-- Enable Supabase Realtime replication (idempotent)
do $$
begin
  alter publication supabase_realtime add table public.bins;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.alerts;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.trucks;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.collection_runs;
exception when duplicate_object then null;
end $$;

-- Seed 12 Smart Dustbins across city zones
insert into public.bins (id, device_id, road_node_id, location, zone, waste_type, x, y, lat, lng, fill_pct, distance_cm, base_fill_rate_per_hour)
values
  ('B-104', 'ESP32-B-104', 'n_market', 'Market Area', 'Market Area', 'Mixed Municipal', 709, 221, 28.6199, 77.2199, 95, 5.0, 6.4),
  ('B-067', 'ESP32-B-067', 'n_riverside', 'Riverside St.', 'Riverside St.', 'Organic & Plastic', 233, 496, 28.6013, 77.1951, 92, 8.0, 5.8),
  ('B-112', 'ESP32-B-112', 'n_bus', 'Bus Depot', 'Bus Depot', 'General Waste', 859, 393, 28.6083, 77.2277, 91, 9.0, 5.5),
  ('B-031', 'ESP32-B-031', 'n_station', 'Station Road', 'Station Road', 'Mixed Municipal', 311, 216, 28.6203, 77.1992, 86, 14.0, 4.9),
  ('B-089', 'ESP32-B-089', 'n_park_e', 'Central Park', 'Central Park', 'Recyclable', 707, 96, 28.6284, 77.2198, 82, 18.0, 4.4),
  ('B-076', 'ESP32-B-076', 'n_school', 'School Lane', 'School Lane', 'Paper & Organic', 126, 218, 28.6201, 77.1896, 76, 24.0, 4.1),
  ('B-052', 'ESP32-B-052', 'n_lake', 'Lake View', 'Lake View', 'General Waste', 874, 256, 28.6176, 77.2284, 64, 36.0, 3.6),
  ('B-018', 'ESP32-B-018', 'n_temple', 'Temple Square', 'Temple Square', 'Organic', 506, 498, 28.6012, 77.2093, 54, 46.0, 3.2),
  ('B-045', 'ESP32-B-045', 'n_hospital', 'City Hospital', 'Market Area', 'Sanitary & General', 709, 389, 28.6085, 77.2199, 43, 57.0, 3.8),
  ('B-024', 'ESP32-B-024', 'n_civic', 'Civic Center', 'Station Road', 'Recyclable', 506, 361, 28.6104, 77.2093, 32, 68.0, 2.6),
  ('B-091', 'ESP32-B-091', 'n_park_w', 'Park West Gate', 'Central Park', 'Organic', 508, 124, 28.6265, 77.2094, 16, 84.0, 2.2),
  ('B-014', 'ESP32-B-014', 'n_plaza', 'East Plaza', 'Bus Depot', 'Plastic & Paper', 859, 496, 28.6013, 77.2277, 9, 91.0, 2.4)
on conflict (id) do nothing;

insert into public.trucks (id, name, driver, capacity_kg, status, next_run, x, y, heading_deg)
values
  ('T-07', 'Truck T-07', 'A. Sharma', 1500, 'ready', '4:30 PM', 325, 375, 0),
  ('T-04', 'Truck T-04', 'M. Verma', 1200, 'ready', '6:00 PM', 325, 375, 0)
on conflict (id) do nothing;

insert into public.alerts (id, bin_id, location, zone, fill_pct, status, status_label, severity, message, acknowledged, resolved)
values
  ('ALT-B-104', 'B-104', 'Market Area', 'Market Area', 95, 'overflowing', 'Overflowing', 'critical', 'Overflowing at 95% capacity — immediate dispatch required', false, false),
  ('ALT-B-067', 'B-067', 'Riverside St.', 'Riverside St.', 92, 'overflowing', 'Overflowing', 'critical', 'Overflowing at 92% capacity — immediate dispatch required', false, false),
  ('ALT-B-112', 'B-112', 'Bus Depot', 'Bus Depot', 91, 'overflowing', 'Overflowing', 'critical', 'Overflowing at 91% capacity — immediate dispatch required', false, false),
  ('ALT-B-031', 'B-031', 'Station Road', 'Station Road', 86, 'nearly_full', 'Almost Full', 'warning', 'Approaching capacity (86%) — predicted overflow in 0.8h', false, false),
  ('ALT-B-089', 'B-089', 'Central Park', 'Central Park', 82, 'nearly_full', 'Almost Full', 'warning', 'Approaching capacity (82%) — predicted overflow in 1.8h', false, false)
on conflict (id) do nothing;

insert into public.collection_runs (id, truck_id, zone, bins_collected, bin_ids, load_kg, distance_km, distance_saved_km, fuel_saved_l, co2_saved_kg, duration_min, completed_at)
values
  ('COL-202601', 'T-07', 'Market Area', 5, array['B-104','B-045','B-089','B-031','B-024'], 495, 6.4, 2.3, 0.87, 2.34, 34, now() - interval '4 hours'),
  ('COL-202602', 'T-04', 'Station Road', 4, array['B-031','B-024','B-076','B-091'], 390, 5.2, 1.9, 0.72, 1.93, 28, now() - interval '11 hours'),
  ('COL-202603', 'T-07', 'Riverside St.', 6, array['B-067','B-018','B-112','B-014','B-052','B-045'], 580, 7.4, 2.9, 1.10, 2.95, 40, now() - interval '28 hours')
on conflict (id) do nothing;
