import type { ClothingItem } from "./types";

/** De vijf kledinggroepen, elk met een eigen rail, van boven naar beneden. */
export const SPOTS = ["coat", "top", "bottom", "shoes", "acc"] as const;
export type Spot = (typeof SPOTS)[number];

export const GROUPS: Record<Spot, { label: string; categories: readonly string[]; hang: "shoulders" | "clips" | "shelf" | "hook"; /** Deel van de hoogte. */ share: number; /** Wat er staat als er nog niets hangt. */ empty: string }> = {
  coat: { label: "Jassen", categories: ["outerwear"], hang: "shoulders", share: 1.2, empty: "Nog geen jas. Hang er een bij" },
  top: { label: "Boven", categories: ["top", "dress"], hang: "shoulders", share: 1.2, empty: "Nog geen trui of shirt. Hang er een op" },
  bottom: { label: "Onder", categories: ["bottom"], hang: "clips", share: 1.34, empty: "Nog geen broek of rok. Hang er een bij" },
  shoes: { label: "Schoenen", categories: ["shoes"], hang: "shelf", share: 0.76, empty: "Nog op blote voeten. Zet er iets neer" },
  acc: { label: "Accessoires", categories: ["accessory"], hang: "hook", share: 0.74, empty: "Nog geen muts of tas. Maak het af" },
};

/** Meer dan dit wordt niet samen beoordeeld. */
export const MAX_PIECES = 12;
/** Hoogte van de rij met extra stukken onder het rek. */
export const EXTRA_ROW = 50;
/** Een groep zonder kleren is een smalle rij: de ruimte is voor wat er wel hangt. */
const BARE_ROW = 44;
export interface RackGrid {
  /** Linkerrand en breedte van de baan met je outfit. */
  x: number;
  col: number;
  /** Het midden van het scherm: links en rechts daarvan is alles elkaars spiegelbeeld. */
  mid: number;
  rows: Record<Spot, { y: number; height: number }>;
  height: number;
}

/** Het vaste raster: wat je aanhebt hangt precies in het midden, met klein aan de randen de naam van de groep en hoeveel je er hebt. */
export function rackGrid(width: number, height: number, bare: Spot[] = []): RackGrid {
  // Even breed als de rest van het scherm even is: dan vallen beide randen precies op een beeldpunt.
  const col = Math.min(176, Math.round(width * 0.2) * 2 + (width % 2)), full = SPOTS.filter((spot) => !bare.includes(spot));
  const total = full.reduce((sum, spot) => sum + GROUPS[spot].share, 0), room = height - bare.length * BARE_ROW;
  const rows = {} as RackGrid["rows"];
  let y = 0;
  for (const spot of SPOTS) {
    const h = bare.includes(spot) ? BARE_ROW : Math.round((room * GROUPS[spot].share) / total);
    rows[spot] = { y, height: h };
    y += h;
  }
  return { x: (width - col) / 2, col, mid: width / 2, rows, height: y };
}

/** Hangt een bewaarde outfit op: het eerste stuk van elke groep aan het rek, de rest erbij. */
export function hangUp(items: ClothingItem[]): { spots: Partial<Record<Spot, ClothingItem>>; extras: ClothingItem[] } {
  const spots: Partial<Record<Spot, ClothingItem>> = {}, extras: ClothingItem[] = [];
  for (const item of items) {
    const spot = SPOTS.find((s) => GROUPS[s].categories.includes(item.category ?? ""));
    if (spot && !spots[spot]) spots[spot] = item;
    else extras.push(item);
  }
  return { spots, extras };
}
/** Hoe strak twee stukken aan elkaar zitten; zonder oordeel ertussenin. */
export function tension(pairs: { a_id: string; b_id: string; score: number }[] | undefined, a: string, b: string): number {
  return pairs?.find((p) => (p.a_id === a && p.b_id === b) || (p.b_id === a && p.a_id === b))?.score ?? 50;
}

const OVER = /vest|trui|hoodie|sweater|overhemd|cardigan|gilet/i;

/** Zou je dit er echt bij aandoen? Geen tweede jas over een jas, geen T-shirt over een trui, geen twee mutsen. */
export function goesWith(item: ClothingItem, outfit: ClothingItem[]): boolean {
  const kind = (item.subcategory ?? "").toLowerCase();
  if (item.category === "accessory") return !kind || !outfit.some((i) => i.subcategory?.toLowerCase() === kind);
  if (item.category === "outerwear") return !outfit.some((i) => i.category === "outerwear");
  return item.category === "top" && OVER.test(kind) && !outfit.some((i) => i.category === "top" && OVER.test(i.subcategory ?? ""));
}
