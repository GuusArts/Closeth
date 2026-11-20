// Gedeelde vocabulaire, gelijk aan supabase/functions/_shared/taxonomy.ts
export const CATEGORIES = ["top", "bottom", "dress", "outerwear", "shoes", "accessory"] as const;
export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export const FORMALITY = ["sport", "casual", "smart_casual", "business", "formal"] as const;
export const PATTERNS = [
  "solid", "striped", "checked", "floral", "graphic", "animal", "dotted", "camouflage", "other",
] as const;

export type Category = (typeof CATEGORIES)[number];
export type Season = (typeof SEASONS)[number];
export type Formality = (typeof FORMALITY)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  top: "Bovenstukken",
  bottom: "Broeken & rokken",
  dress: "Jurken",
  outerwear: "Jassen",
  shoes: "Schoenen",
  accessory: "Accessoires",
};

/** Enkelvoudige labels, bv. voor een kenmerkregel. */
export const CATEGORY_SINGULAR: Record<Category, string> = {
  top: "Bovenstuk",
  bottom: "Broek / rok",
  dress: "Jurk",
  outerwear: "Jas",
  shoes: "Schoenen",
  accessory: "Accessoire",
};

export const SEASON_LABELS: Record<Season, string> = {
  spring: "Lente",
  summer: "Zomer",
  autumn: "Herfst",
  winter: "Winter",
};

export const FORMALITY_LABELS: Record<Formality, string> = {
  sport: "Sport",
  casual: "Casual",
  smart_casual: "Smart casual",
  business: "Zakelijk",
  formal: "Formeel",
};

export const PATTERN_LABELS: Record<string, string> = {
  solid: "Effen",
  striped: "Gestreept",
  checked: "Geruit",
  floral: "Bloemen",
  graphic: "Print",
  animal: "Dierenprint",
  dotted: "Stippen",
  camouflage: "Camouflage",
  other: "Anders",
};

export function currentSeason(date = new Date()): Season {
  const m = date.getMonth(); // noordelijk halfrond
  if (m >= 2 && m <= 4) return "spring";
  if (m >= 5 && m <= 7) return "summer";
  if (m >= 8 && m <= 10) return "autumn";
  return "winter";
}
