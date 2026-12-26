-- Klaarleggen voor een dag, en stukken die in de was zitten. Herhaalbaar.

-- In de was: het stuk blijft in je kast, maar hangt even niet aan het rek en komt niet in een voorstel.
alter table public.clothing_items add column if not exists in_wash boolean not null default false;

-- Wat je voor een dag hebt klaargelegd. Per dag een outfit; opnieuw klaarleggen vervangt de vorige.
create table if not exists public.plans (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  item_ids uuid[] not null check (cardinality(item_ids) between 1 and 12),
  occasion text check (char_length(occasion) <= 40),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.plans enable row level security;
drop policy if exists "eigen plannen" on public.plans;
create policy "eigen plannen" on public.plans
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.plans to authenticated;
