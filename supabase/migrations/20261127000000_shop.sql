-- Online winkelsuggesties: stukken die je (nog) niet hebt, maar je kast aanvullen.
-- Ze zijn gewone kledingstukken met owned = false, zodat outfits en virtueel
-- passen er zonder extra code mee werken. Herhaalbaar.

alter table public.clothing_items
  add column if not exists owned boolean not null default true,
  add column if not exists shop_title text,
  add column if not exists shop_url text,
  add column if not exists shop_source text,
  add column if not exists price numeric(10, 2),
  add column if not exists currency text,
  add column if not exists reasoning text;

-- Zonder winkel-zoekdienst hebben suggesties soms (nog) geen foto.
alter table public.clothing_items alter column image_path drop not null;

create index if not exists clothing_items_owned_idx on public.clothing_items (user_id, owned, created_at desc);

-- Nieuw soort AI-gebruik: winkelsuggesties.
alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check
  check (kind in ('classify', 'generate', 'tryon', 'shop'));
