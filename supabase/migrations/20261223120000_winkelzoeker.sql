-- Zoeken bij winkels telt apart, zodat het gratis tegoed van de zoekdienst niet ongemerkt opraakt.
alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check
  check (kind in ('classify', 'generate', 'tryon', 'shop', 'find'));
