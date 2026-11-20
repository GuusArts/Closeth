-- Closeth: initieel schema
-- Alle tabellen zijn per gebruiker afgeschermd met Row Level Security (RLS).
-- Herhaalbaar: veilig om opnieuw uit te voeren na een half gelukte poging.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Profielen
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  -- pad in de 'photos' bucket van de standaard pasfoto (lichaamsfoto)
  default_photo_path text,
  -- maximaal aantal virtuele pasbeurten per dag (kostenbeheersing)
  daily_tryon_limit int not null default 5,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Kledingstukken
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.clothing_category as enum ('top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessory');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.ai_status as enum ('pending', 'processing', 'done', 'failed');
exception when duplicate_object then null;
end $$;

create table if not exists public.clothing_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  image_path text not null,               -- pad in de 'wardrobe' bucket
  name text,
  category public.clothing_category,
  subcategory text,                       -- bv. 't-shirt', 'jeans', 'sneakers'
  colors text[] not null default '{}',
  primary_color text,
  pattern text,                           -- effen, gestreept, geruit, print, ...
  materials text[] not null default '{}',
  seasons text[] not null default '{}',   -- spring/summer/autumn/winter
  formality text,                         -- casual/smart_casual/business/formal/sport
  warmth smallint check (warmth between 1 and 5),
  style_tags text[] not null default '{}',
  brand text,
  notes text,
  ai_status public.ai_status not null default 'pending',
  ai_error text,
  times_worn int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists clothing_items_user_idx on public.clothing_items (user_id, created_at desc);
create index if not exists clothing_items_category_idx on public.clothing_items (user_id, category);
create index if not exists clothing_items_seasons_idx on public.clothing_items using gin (seasons);

-- ---------------------------------------------------------------------------
-- Outfits
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.outfit_source as enum ('manual', 'ai');
exception when duplicate_object then null;
end $$;

create table if not exists public.outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  source public.outfit_source not null default 'manual',
  occasion text,
  season text,
  reasoning text,                         -- uitleg van de AI waarom dit samen past
  is_favorite boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists outfits_user_idx on public.outfits (user_id, created_at desc);

create table if not exists public.outfit_items (
  outfit_id uuid not null references public.outfits (id) on delete cascade,
  item_id uuid not null references public.clothing_items (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  position smallint not null default 0,
  primary key (outfit_id, item_id)
);

-- ---------------------------------------------------------------------------
-- Virtueel passen
-- ---------------------------------------------------------------------------
create table if not exists public.tryon_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  outfit_id uuid references public.outfits (id) on delete set null,
  photo_path text not null,               -- bronfoto in 'photos' bucket
  result_path text,                       -- resultaat in 'photos' bucket
  status public.ai_status not null default 'processing',
  error text,
  provider text,
  created_at timestamptz not null default now()
);

create index if not exists tryon_results_user_idx on public.tryon_results (user_id, created_at desc);

-- Gebruikslog voor AI-kosten en rate limiting. Alleen insert/select, nooit
-- update/delete door de gebruiker, zodat limieten niet te omzeilen zijn.
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('classify', 'generate', 'tryon')),
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_user_kind_idx on public.ai_usage (user_id, kind, created_at desc);

-- updated_at bijhouden
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists clothing_items_touch on public.clothing_items;
create trigger clothing_items_touch
  before update on public.clothing_items
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.clothing_items enable row level security;
alter table public.outfits enable row level security;
alter table public.outfit_items enable row level security;
alter table public.tryon_results enable row level security;
alter table public.ai_usage enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "own items" on public.clothing_items;
create policy "own items" on public.clothing_items
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own outfits" on public.outfits;
create policy "own outfits" on public.outfits
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own outfit items" on public.outfit_items;
create policy "own outfit items" on public.outfit_items
  for all using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.outfits o where o.id = outfit_id and o.user_id = auth.uid())
    and exists (select 1 from public.clothing_items c where c.id = item_id and c.user_id = auth.uid())
  );

drop policy if exists "own tryons" on public.tryon_results;
create policy "own tryons" on public.tryon_results
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "read own usage" on public.ai_usage;
create policy "read own usage" on public.ai_usage
  for select using (user_id = auth.uid());
drop policy if exists "insert own usage" on public.ai_usage;
create policy "insert own usage" on public.ai_usage
  for insert with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Storage: privé buckets, elke gebruiker alleen in eigen map  <uid>/...
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('wardrobe', 'wardrobe', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('photos',   'photos',   false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "own files read" on storage.objects;
create policy "own files read" on storage.objects for select
  using (bucket_id in ('wardrobe', 'photos') and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own files insert" on storage.objects;
create policy "own files insert" on storage.objects for insert
  with check (bucket_id in ('wardrobe', 'photos') and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own files update" on storage.objects;
create policy "own files update" on storage.objects for update
  using (bucket_id in ('wardrobe', 'photos') and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own files delete" on storage.objects;
create policy "own files delete" on storage.objects for delete
  using (bucket_id in ('wardrobe', 'photos') and (storage.foldername(name))[1] = auth.uid()::text);
