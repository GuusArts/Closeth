-- Hoe goed past een outfit bij elkaar? Herhaalbaar.
-- fit_vector: wat het neurale netwerk in de foto ziet (kleur, patroon, stijl), per stuk een keer berekend.
-- Leeg ({}) betekent: de foto kon niet gelezen worden. fit_version: bij welk model de getallen horen.
alter table public.clothing_items
  add column if not exists fit_vector real[],
  add column if not exists fit_version smallint;

-- 0-100: beter dan zoveel procent van de willekeurige combinaties.
alter table public.outfits add column if not exists score smallint check (score between 0 and 100);
