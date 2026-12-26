// Hoe je een stuk noemt als je erover praat: "Zwarte jeans", niet de lange productnaam van de winkel.
// Zelfde regels als supabase/functions/_shared/names.ts.
export interface Named {
  name?: string | null;
  subcategory?: string | null;
  primary_color?: string | null;
  shop_title?: string | null;
}

const BENT: Record<string, string> = { zwart: "zwarte", wit: "witte", grijs: "grijze", blauw: "blauwe", groen: "groene", rood: "rode", bruin: "bruine", geel: "gele", paars: "paarse" };
/** Het-woorden houden hun kleur kort: wit overhemd, zwart shirt. */
const HET = /(shirt|hemd|vest|colbert|jack|top|topje|horloge|sieraad|pak|bovenstuk|accessoire)$/;
export const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

export function plainName(i: Named): string {
  const own = i.name?.trim(), title = i.shop_title?.toLowerCase();
  // Zelf bedacht, of van het herkennen: dat is al een gewone naam.
  if (own && !(title && title.includes(own.toLowerCase()))) return capital(own);
  const kind = i.subcategory?.trim().toLowerCase();
  if (!kind) return own ? capital(own) : "Kledingstuk";
  const color = i.primary_color?.trim().toLowerCase();
  return capital(color ? `${HET.test(kind) ? color : BENT[color] ?? color} ${kind}` : kind);
}
