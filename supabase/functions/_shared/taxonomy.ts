import { z } from "./deps_ai.ts";

// Gedeelde vocabulaire, gelijk aan mobile/src/lib/taxonomy.ts
export const CATEGORIES = ["top", "bottom", "dress", "outerwear", "shoes", "accessory"] as const;
export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export const FORMALITY = ["sport", "casual", "smart_casual", "business", "formal"] as const;
export const PATTERNS = [
  "solid", "striped", "checked", "floral", "graphic", "animal", "dotted", "camouflage", "other",
] as const;

export const ClassificationSchema = z.object({
  name: z.string().describe("Korte Nederlandse naam, bv. 'Lichtblauwe slim-fit jeans'"),
  category: z.enum(CATEGORIES),
  subcategory: z.string().describe("Specifiek type in het Nederlands, bv. 'jeans', 't-shirt', 'sneakers'"),
  primary_color: z.string().describe("Hoofdkleur in het Nederlands"),
  colors: z.array(z.string()).describe("Alle zichtbare kleuren in het Nederlands"),
  pattern: z.enum(PATTERNS),
  materials: z.array(z.string()).describe("Waarschijnlijke materialen in het Nederlands, bv. 'katoen', 'denim', 'wol'"),
  seasons: z.array(z.enum(SEASONS)).describe("Seizoenen waarin het stuk goed te dragen is"),
  formality: z.enum(FORMALITY),
  warmth: z.number().int().describe("1 = heel luchtig, 5 = zeer warm"),
  style_tags: z.array(z.string()).describe("Stijlkenmerken in het Nederlands, bv. 'minimalistisch', 'streetwear'"),
  brand: z.string().nullable().describe("Merk als het zichtbaar is, anders null"),
  is_clothing: z.boolean().describe("false als de foto geen kledingstuk of accessoire toont"),
});
export type Classification = z.infer<typeof ClassificationSchema>;

// Minder strikte modellen (gratis tiers) schrijven waarden soms net anders:
// hoofdletters, Nederlands, synoniemen. Dit zet ze om voordat we valideren.
const SYNONYMS: Record<string, string> = {
  // seizoenen
  lente: "spring", voorjaar: "spring", zomer: "summer", herfst: "autumn", najaar: "autumn", fall: "autumn",
  // categorieën
  bovenstuk: "top", shirt: "top", trui: "top", broek: "bottom", rok: "bottom", jurk: "dress",
  jas: "outerwear", jacket: "outerwear", coat: "outerwear", schoenen: "shoes", schoen: "shoes",
  accessoire: "accessory", accessories: "accessory",
  // formaliteit
  "smart casual": "smart_casual", "smart-casual": "smart_casual", zakelijk: "business",
  formeel: "formal", sportief: "sport",
  // patronen
  effen: "solid", plain: "solid", gestreept: "striped", stripes: "striped", geruit: "checked",
  plaid: "checked", bloemen: "floral", print: "graphic", gestipt: "dotted", polka: "dotted",
};

function norm(value: unknown, allowed: readonly string[], fallback?: string): unknown {
  if (typeof value !== "string") return value;
  const v = value.trim().toLowerCase();
  if (allowed.includes(v)) return v;
  const mapped = SYNONYMS[v];
  if (mapped && allowed.includes(mapped)) return mapped;
  return fallback ?? v;
}

export function normalizeClassification(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const r = { ...(raw as Record<string, unknown>) };
  r.category = norm(r.category, CATEGORIES);
  r.pattern = norm(r.pattern, PATTERNS, "other");
  r.formality = norm(r.formality, FORMALITY, "casual");
  if (Array.isArray(r.seasons)) r.seasons = r.seasons.map((s) => norm(s, SEASONS)).filter((s) => SEASONS.includes(s as never));
  if (typeof r.warmth === "string") r.warmth = parseInt(r.warmth, 10);
  if (typeof r.warmth === "number") r.warmth = Math.round(r.warmth);
  for (const key of ["colors", "materials", "style_tags"]) {
    if (typeof r[key] === "string") r[key] = String(r[key]).split(/[,/]/).map((s) => s.trim()).filter(Boolean);
    if (r[key] == null) r[key] = [];
  }
  if (r.brand === undefined || r.brand === "") r.brand = null;
  if (typeof r.is_clothing !== "boolean") r.is_clothing = true;
  return r;
}
