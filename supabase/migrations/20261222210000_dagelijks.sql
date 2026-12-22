-- Dagelijks gebruik: wat droeg je wanneer, en wat vind je van combinaties. Herhaalbaar.

-- ---------------------------------------------------------------------------
-- Draaglogboek: een regel per stuk per dag (twee keer tikken telt niet dubbel).
-- ---------------------------------------------------------------------------
create table if not exists public.wears (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  worn_on date not null,
  item_id uuid not null references public.clothing_items (id) on delete cascade,
  outfit_id uuid references public.outfits (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, worn_on, item_id)
);
create index if not exists wears_item_idx on public.wears (item_id, worn_on desc);
alter table public.wears enable row level security;
drop policy if exists "eigen draaglogboek" on public.wears;
create policy "eigen draaglogboek" on public.wears
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.clothing_items i where i.id = item_id and i.user_id = (select auth.uid()))
  );
grant select, insert, update, delete on public.wears to authenticated;

alter table public.clothing_items add column if not exists last_worn date;

-- times_worn en last_worn volgen het logboek vanzelf.
create or replace function public.count_wears()
returns trigger language plpgsql set search_path = '' as $$
declare item uuid;
begin
  item := case when tg_op = 'DELETE' then old.item_id else new.item_id end;
  update public.clothing_items set
    times_worn = (select count(*) from public.wears w where w.item_id = item),
    last_worn = (select max(w.worn_on) from public.wears w where w.item_id = item)
  where id = item;
  return null;
end $$;
drop trigger if exists wears_count on public.wears;
create trigger wears_count after insert or delete or update of worn_on on public.wears
  for each row execute function public.count_wears();

-- ---------------------------------------------------------------------------
-- Smaak: goed, niet goed of nooit samen. item_ids altijd gesorteerd opslaan.
-- ---------------------------------------------------------------------------
create table if not exists public.taste (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_ids uuid[] not null check (cardinality(item_ids) between 2 and 10),
  verdict text not null check (verdict in ('like', 'dislike', 'never')),
  created_at timestamptz not null default now(),
  primary key (user_id, item_ids)
);
alter table public.taste enable row level security;
drop policy if exists "eigen smaak" on public.taste;
create policy "eigen smaak" on public.taste
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.taste to authenticated;
