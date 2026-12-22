-- Uitgeknipte foto (PNG met doorzichtige achtergrond) om aan de rail te hangen. Herhaalbaar.
-- cutout_ratio: breedte gedeeld door hoogte, zodat de app de plek kan reserveren.
alter table public.clothing_items
  add column if not exists cutout_path text,
  add column if not exists cutout_ratio real;
