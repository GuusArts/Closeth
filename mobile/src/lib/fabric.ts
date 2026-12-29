// De stof van een kledingstuk. Eén woord per stuk, en alles luistert ernaar: hoe strak het gestreken wordt, hoe het
// aan het rek zwaait en hoe stijf en zwaar het in 3D hangt.
// fabricOf is gelijk aan die in supabase/functions/_shared/fabric.ts (ml/README.md, "Stof").

export const FABRICS = [
  "tricot", "brei", "katoen", "linnen", "satijn", "denim", "keper", "corduroy", "wol", "leer", "suede", "nylon", "dons",
] as const;
export type Fabric = (typeof FABRICS)[number];

export const FABRIC_LABELS: Record<Fabric, string> = {
  tricot: "Tricot",
  brei: "Gebreid",
  katoen: "Katoen",
  linnen: "Linnen",
  satijn: "Satijn",
  denim: "Denim",
  keper: "Stevig katoen",
  corduroy: "Ribfluweel",
  wol: "Wol",
  leer: "Leer",
  suede: "Suède",
  nylon: "Nylon",
  dons: "Gewatteerd",
};

/** Hoe het aan een hanger beweegt. */
export interface Sway {
  /** Zoveel graden zwaait het mee. */
  deg: number;
  /** Hoe strak het terugveert: zwaar gaat traag. */
  stiffness: number;
  /** Hoe snel het weer stilhangt: laag wappert lang na. */
  damping: number;
}
const SWAY: Record<Fabric, Sway> = {
  satijn: { deg: 8.5, stiffness: 70, damping: 2.4 },
  nylon: { deg: 6.5, stiffness: 150, damping: 5 },
  tricot: { deg: 6, stiffness: 110, damping: 4 },
  katoen: { deg: 5.5, stiffness: 125, damping: 5 },
  linnen: { deg: 5.5, stiffness: 110, damping: 5 },
  brei: { deg: 4.5, stiffness: 72, damping: 4.6 },
  keper: { deg: 3.8, stiffness: 130, damping: 7.5 },
  dons: { deg: 3.8, stiffness: 88, damping: 7 },
  corduroy: { deg: 3.2, stiffness: 110, damping: 8 },
  denim: { deg: 3, stiffness: 135, damping: 9 },
  wol: { deg: 2.8, stiffness: 72, damping: 7.4 },
  suede: { deg: 2.4, stiffness: 100, damping: 10 },
  leer: { deg: 1.8, stiffness: 125, damping: 14 },
};
export const swayOf = (f: string | null | undefined): Sway => SWAY[f as Fabric] ?? SWAY.keper;

interface Words { category?: string | null; subcategory?: string | null; name?: string | null; materials?: string[] | null; warmth?: number | null }

/**
 * Welke stof is dit? Eerst het materiaal, dan het soort stuk; een wollen trui is gebreid, een wollen jas niet.
 * guess: hoe zeker het netwerk op de foto een materiaal zag. Dat telt alleen als de woorden het openlaten.
 */
export function fabricOf(item: Words, guess: Record<string, number> = {}): Fabric | null {
  if (item.category === "shoes" || item.category === "accessory") {
    const all = `${item.subcategory ?? ""} ${item.name ?? ""}`.toLowerCase();
    if (/muts|sjaal|want|handschoen/.test(all)) return "brei";
    return null;
  }
  const kind = `${item.subcategory ?? ""} ${item.name ?? ""}`.toLowerCase(), made = (item.materials ?? []).join(" ").toLowerCase(), main = (item.materials?.[0] ?? "").toLowerCase(), all = `${kind} ${made}`;
  const is = (r: RegExp) => r.test(all), sort = (r: RegExp) => r.test(kind);
  const saw = (m: string, least: number) => !made && (guess[m] ?? 0) >= least;
  if (is(/\bjeans?\b|denim|spijker/)) return "denim";
  if (is(/corduroy|ribfluweel|ribbroek/)) return "corduroy";
  if (is(/su[eè]de|nubuck/)) return "suede";
  if (is(/\bleer|leren|leather/)) return "leer";
  if (is(/zijde|silk|satijn|satin/)) return "satijn";
  if (is(/linnen|linen/)) return "linnen";
  if (sort(/dons|puffer|\bdown\b|padded|quilted|bodywarmer|gewatteerd|winterjas|parka/) && !is(/\bwol|wool/)) return saw("wol", 0.45) ? "wol" : "dons";
  if (sort(/regenjas|windjack|windbreaker|rain|shell|bomber|trainingsjack|track ?jacket|nylon/) || /nylon|polyamide/.test(main)) return "nylon";
  if (sort(/canvas|twill|ripstop|\bduck\b|cargo|chino|workwear|werkbroek/)) return "keper";
  if (sort(/\bknit|gebreid|kabeltrui|cable/)) return "brei";
  if (sort(/hoodie|\bhood\b|hooded|sweat|fleece|jogg|legging|sport|t-?shirt|\btee\b|polo|long ?sleeve|hemdje|crew/)) return "tricot";
  if (sort(/trui|vest\b|cardigan|pullover|sweater|jumper/)) return "brei";
  if (sort(/overhemd|blouse|\bhemd|\bshirt|poplin|oxford/)) return "katoen";
  if (/wol|wool|tweed|kasjmier|cashmere/.test(made) || sort(/mantel|blazer|colbert|peacoat/)) return "wol";
  if (item.category === "outerwear") {
    if (saw("leer", 0.45)) return "leer";
    if (saw("denim", 0.5)) return "denim";
    if (saw("wol", 0.45)) return "wol";
    return /synthetisch|polyester/.test(made) || !made ? "nylon" : "keper";
  }
  if (item.category === "bottom") {
    if (saw("denim", 0.7)) return "denim";
    if (saw("leer", 0.6)) return "leer";
    if (/viscose/.test(made)) return "satijn";
    return "keper";
  }
  if (item.category === "dress") return /viscose|synthetisch|polyester/.test(made) ? "satijn" : "katoen";
  return item.category === "top" ? "tricot" : null;
}

/** Van een trui met hangende mouwen ligt er een uitsnede naast met de mouwen wijd: die gebruikt 3D. Anders is het dezelfde. */
export const flatOf = (cutout: string) => cutout.replace(/_h\.(png|webp)$/, "_p.$1");
/** Alle bestanden die bij deze foto's en uitsnedes horen, om op te ruimen. */
export const filesOf = (paths: (string | null | undefined)[]) => [...new Set(paths.flatMap((p) => (p ? [p, flatOf(p)] : [])))];
