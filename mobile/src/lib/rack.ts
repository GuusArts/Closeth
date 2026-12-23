import type { Point } from "@/components/Thread";
import type { ClothingItem } from "./types";

/** De vijf vaste plekken aan het rek, in de volgorde waarin de draad ze aan elkaar rijgt. */
export const SPOTS = ["coat", "top", "acc", "bottom", "shoes"] as const;
export type Spot = (typeof SPOTS)[number];

/** Meer dan dit wordt niet samen beoordeeld. */
export const MAX_PIECES = 12;
/** Hoogte van de knopenrij onder het rek. */
export const BUTTON_ROW = 76;

export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Hoe het rek is opgehangen: links bovenstuk, accessoire en schoenen, rechts jas en broek. */
export function rackFrames(width: number, height: number): Record<Spot, Frame> {
  const w = width / 2, a = Math.round(height * 0.41), b = Math.round(height * 0.32);
  return {
    coat: { x: w, y: 0, width: w, height: a },
    top: { x: 0, y: 0, width: w, height: a },
    acc: { x: 0, y: a, width: w, height: b },
    bottom: { x: w, y: a, width: w, height: height - a },
    shoes: { x: 0, y: a + b, width: w, height: height - a - b },
  };
}

/** Waar de draad door een stuk gaat. */
export function stitchPoint(spot: Spot, f: Frame): Point {
  const [x, y] = { coat: [0.42, 0.5], top: [0.56, 0.62], acc: [0.5, 0.56], bottom: [0.5, 0.4], shoes: [0.5, 0.72] }[spot];
  return { x: f.x + f.width * x, y: f.y + f.height * y };
}

/** Hangt een bewaarde outfit op: het eerste stuk van elke soort aan het rek, de rest als knoop aan de draad. */
export function hangUp(items: ClothingItem[]): { spots: Partial<Record<Spot, ClothingItem>>; extras: ClothingItem[] } {
  const spots: Partial<Record<Spot, ClothingItem>> = {}, extras: ClothingItem[] = [];
  const home: Record<string, Spot> = { outerwear: "coat", top: "top", dress: "top", accessory: "acc", bottom: "bottom", shoes: "shoes" };
  for (const item of items) {
    const spot = home[item.category ?? ""];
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
