import { z } from "./deps.ts";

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
