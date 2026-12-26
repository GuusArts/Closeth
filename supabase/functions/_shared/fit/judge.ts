// Een stuk uit de winkel naast je eigen kast: waar gaat het mee samen, en heb je al zoiets?
import { plainName } from "../names.ts";
import { canRate, rate } from "./score.ts";
import { type Liking, type Piece, suggest } from "./suggest.ts";

export interface Judged {
  id: string;
  /** Met hoeveel van je eigen stukken het samengaat, en met hoeveel we het vergeleken. */
  goes: number;
  of: number;
  /** Een eigen stuk van dezelfde soort en kleur. */
  twin: { id: string; name: string } | null;
  /** De beste outfits ermee, uit je eigen kast. */
  outfits: { item_ids: string[]; score: number | null }[];
}

/** Vanaf hier past een paar: beter dan de helft van alle willekeurige paren. */
const GOES = 50;
/** Wat je er nooit naast draagt, vergelijken we niet: een jurk met een broek, twee broeken. */
const APART: Record<string, string[]> = { dress: ["dress", "bottom", "top"], bottom: ["bottom", "dress"], top: ["top", "dress"], shoes: ["shoes"], outerwear: ["outerwear"] };
const same = (a?: string | null, b?: string | null) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

type Fabricked = Piece & { fabric?: string | null };

export function judge(piece: Fabricked, mine: Fabricked[], season?: string, liking?: Liking): Judged {
  const own = mine.filter((i) => i.id !== piece.id), apart = APART[piece.category ?? ""] ?? [];
  // Een accessoire zegt weinig over een trui; dat telt alleen mee als er verder niets is.
  const near = own.filter((i) => canRate(i) && !apart.includes(i.category!)), main = near.filter((i) => i.category !== "accessory");
  const mates = canRate(piece) ? (main.length ? main : near) : [];
  // Een leren jas lijkt niet op een nylon jas, ook al zijn ze allebei zwart.
  const cloth = (i: Fabricked) => !i.fabric || !piece.fabric || i.fabric === piece.fabric;
  const twin = own.find((i) => i.category === piece.category && cloth(i) && same(i.subcategory, piece.subcategory) && same(i.primary_color, piece.primary_color));
  // Een zomerjurk in de uitverkoop past niet bij de winter van nu, maar wel bij je zomerkleren.
  const when = !season || !piece.seasons.length || piece.seasons.includes(season) ? season : piece.seasons[0];
  const outfits = suggest([piece, ...own.filter((i) => !i.in_wash)], { pins: [piece.id], season: when, count: 3 }, liking)
    .filter((o) => o.items.length >= 2)
    .map((o) => ({ item_ids: o.items.map((i) => i.id), score: o.score }))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  return {
    id: piece.id,
    goes: mates.filter((m) => rate([piece, m]).score >= GOES).length,
    of: mates.length,
    twin: twin ? { id: twin.id, name: plainName(twin) } : null,
    outfits,
  };
}
