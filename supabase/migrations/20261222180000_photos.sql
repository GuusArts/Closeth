-- Meerdere foto's per kledingstuk. image_path blijft de gekozen (definitieve) foto. Herhaalbaar.
-- Elk element: { path, cutout_path, cutout_ratio, quality } en tijdens het herkennen ook { seen }.
alter table public.clothing_items
  add column if not exists photos jsonb not null default '[]'::jsonb;
