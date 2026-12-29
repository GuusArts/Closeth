// De stof van een kledingstuk. Eén woord per stuk, en alles luistert ernaar: hoe strak we het strijken, hoe het
// aan het rek zwaait en hoe stijf en zwaar het in 3D hangt.
// Gelijk aan mobile/src/lib/fabric.ts (ml/README.md, "Stof").

export const FABRICS = [
  "tricot", "brei", "katoen", "linnen", "satijn", "denim", "keper", "corduroy", "wol", "leer", "suede", "nylon", "dons",
] as const;
export type Fabric = (typeof FABRICS)[number];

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

/** Hoe strijk je deze stof? */
export interface Care {
  /** 0-1: hoeveel van de vouwen gaat eruit. */
  flat: number;
  /** 0-1: hoeveel van grote lichte en donkere vlakken gaat eruit. Een spijkerbroek is verwassen, leer glanst: dat hoort zo. */
  broad: number;
  /** 0-1: hoeveel van dunne lijntjes gaat eruit. Vouwresten in een overhemd, maar steken in een trui. */
  thin: number;
  /** 0-1: hoe dik en rond oogt de stof aan de rand? Een donsjas bolt, een overhemd is plat. */
  body: number;
}
const CARE: Record<Fabric, Care> = {
  tricot: { flat: 0.95, broad: 0.95, thin: 0.8, body: 0.35 },
  brei: { flat: 0.92, broad: 0.95, thin: 0.35, body: 0.7 },
  katoen: { flat: 0.97, broad: 0.95, thin: 0.85, body: 0.25 },
  linnen: { flat: 0.9, broad: 0.95, thin: 0.55, body: 0.25 },
  satijn: { flat: 0.88, broad: 0.85, thin: 0.8, body: 0.35 },
  denim: { flat: 0.92, broad: 0.4, thin: 0.5, body: 0.45 },
  keper: { flat: 0.95, broad: 0.92, thin: 0.75, body: 0.35 },
  corduroy: { flat: 0.9, broad: 0.9, thin: 0.3, body: 0.5 },
  wol: { flat: 0.92, broad: 0.93, thin: 0.45, body: 0.6 },
  leer: { flat: 0.7, broad: 0.5, thin: 0.5, body: 0.55 },
  suede: { flat: 0.85, broad: 0.7, thin: 0.6, body: 0.5 },
  nylon: { flat: 0.92, broad: 0.88, thin: 0.6, body: 0.45 },
  dons: { flat: 0.6, broad: 0.95, thin: 0.15, body: 1 },
};
/** shop: een winkelfoto is al gestreken en goed belicht. Daar halen we alleen het laatste beetje uit, dan blijft de stof echt. */
export function care(f: Fabric | null | undefined, shop = false): Care {
  const c = CARE[f ?? "keper"];
  return shop ? { flat: c.flat * 0.4, broad: c.broad * 0.28, thin: c.thin * 0.28, body: c.body } : c;
}
export const isFabric = (v: unknown): v is Fabric => FABRICS.includes(v as Fabric);

/** Van een trui met hangende mouwen ligt er een uitsnede naast met de mouwen wijd: die gebruikt 3D. Anders is het dezelfde. */
export const flatOf = (cutout: string) => cutout.replace(/_h\.(png|webp)$/, "_p.$1");
/** Alle bestanden die bij deze foto's en uitsnedes horen, om op te ruimen. */
export const filesOf = (paths: (string | null | undefined)[]) => [...new Set(paths.flatMap((p) => (p ? [p, flatOf(p)] : [])))];
