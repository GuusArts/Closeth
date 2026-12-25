-- De stof van een kledingstuk: bepaalt hoe strak het gestreken wordt en hoe het beweegt, aan het rek en in 3D.
-- De woorden staan in _shared/fabric.ts en mobile/src/lib/fabric.ts.
alter table public.clothing_items
  add column if not exists fabric text check (fabric in ('tricot', 'brei', 'katoen', 'linnen', 'satijn', 'denim', 'keper', 'corduroy', 'wol', 'leer', 'suede', 'nylon', 'dons')),
  -- true: zelf gekozen, dus daar komt het herkennen niet meer aan.
  add column if not exists fabric_by_hand boolean not null default false;
