-- =============================================================================
-- Twenty-One Racing Team — Schéma Supabase (https://jquqmsikvsdymsoglmed.supabase.co)
-- Note : à aligner exactement avec les colonnes inspectées sur twjpjzalyvbsdpbzhqln
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Catalogue des voitures (reprises depuis l'ancienne base)
create table if not exists public.cars (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  name text not null,
  manufacturer text not null default '',
  category text not null default 'GT3',
  livery_name text,
  image_url text,
  created_at timestamptz not null default now()
);

-- 2. Profils des pilotes (équipe actuelle de 18 pilotes + fondateur)
create table if not exists public.drivers (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  steam_id text unique not null,
  steam_name text not null,
  full_name text,
  avatar_url text,
  role text not null default 'driver' check (role in ('founder', 'driver')),
  car_number integer,
  favorite_car_id uuid references public.cars(id) on delete set null,
  country text,
  sim_rig text,
  bio text,
  is_active boolean not null default true,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Courses organisées
create table if not exists public.races (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  track_name text not null,
  race_date timestamptz not null,
  car_class text not null default 'GT3',
  session_format text not null default 'Essais · Qualifs · Course',
  status text not null default 'upcoming' check (status in ('upcoming', 'completed', 'cancelled')),
  notes text,
  created_by_steam_id text references public.drivers(steam_id) on delete set null,
  created_at timestamptz not null default now()
);

-- 4. Résultats par course/session et par pilote (alimentés par le collecteur JSON)
create table if not exists public.race_results (
  id uuid primary key default gen_random_uuid(),
  race_id uuid not null references public.races(id) on delete cascade,
  driver_steam_id text not null references public.drivers(steam_id) on delete cascade,
  car_id uuid references public.cars(id) on delete set null,
  position integer not null,
  best_lap_ms integer,
  total_time_ms integer,
  gap_ms integer,
  laps_completed integer not null default 0,
  points integer not null default 0,
  created_at timestamptz not null default now(),
  unique (race_id, driver_steam_id)
);

-- 5. Médias & photos des courses (ajoutés par le fondateur depuis son profil)
create table if not exists public.race_media (
  id uuid primary key default gen_random_uuid(),
  race_id uuid references public.races(id) on delete set null,
  title text not null,
  caption text,
  image_url text not null,
  storage_path text,
  uploaded_by_steam_id text references public.drivers(steam_id) on delete set null,
  created_at timestamptz not null default now()
);

-- 6. Messagerie entre pilotes (canal équipe + messages privés)
create table if not exists public.driver_messages (
  id uuid primary key default gen_random_uuid(),
  sender_steam_id text not null references public.drivers(steam_id) on delete cascade,
  recipient_steam_id text references public.drivers(steam_id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

-- Index pour performances
create index if not exists idx_drivers_steam_id on public.drivers(steam_id);
create index if not exists idx_races_date on public.races(race_date desc);
create index if not exists idx_race_results_race on public.race_results(race_id, position asc);
create index if not exists idx_race_media_race on public.race_media(race_id, created_at desc);
create index if not exists idx_driver_messages_created on public.driver_messages(created_at asc);

-- Row Level Security
alter table public.cars enable row level security;
alter table public.drivers enable row level security;
alter table public.races enable row level security;
alter table public.race_results enable row level security;
alter table public.race_media enable row level security;
alter table public.driver_messages enable row level security;

drop policy if exists "Read cars" on public.cars;
create policy "Read cars" on public.cars for select using (true);

drop policy if exists "Read drivers" on public.drivers;
create policy "Read drivers" on public.drivers for select using (true);

drop policy if exists "Read races" on public.races;
create policy "Read races" on public.races for select using (true);

drop policy if exists "Read race_results" on public.race_results;
create policy "Read race_results" on public.race_results for select using (true);

drop policy if exists "Read race_media" on public.race_media;
create policy "Read race_media" on public.race_media for select using (true);

drop policy if exists "Read driver_messages" on public.driver_messages;
create policy "Read driver_messages" on public.driver_messages for select using (true);

-- Permissions PostgreSQL explicites (indispensable pour éviter "permission denied for table ...")
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all privileges on all tables in schema public to postgres, service_role;
grant all privileges on all sequences in schema public to postgres, service_role;
grant select on all tables in schema public to anon, authenticated;

-- Bucket Storage pour les photos des courses et avatars pilotes
insert into storage.buckets (id, name, public)
values ('race-media', 'race-media', true)
on conflict (id) do nothing;
