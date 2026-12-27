// Outfits die Closeth voorstelt. Er ligt er altijd een klaar, dus "Verras me" hoeft niet te wachten.
import { suggestOutfits, type Suggested, type Wish } from "./api";
import { localDay } from "./daily";
import { keep, kept } from "./keep";
import { rememberFit } from "./useFit";

interface Pile {
  ready: Suggested[];
  seen: string[];
  busy?: Promise<void>;
}
const piles = new Map<string, Pile>();
const keyOf = (ids: string[]) => [...ids].sort().join(",");

/** Wat er vandaag al hing: je outfit blijft dezelfde tot je om iets anders vraagt. Zonder gelegenheid: waarvoor dan ook. */
export function hungToday(occasion?: string): string[] | undefined {
  const before = kept<{ date: string; occasion: string; ids: string[] }>("start");
  return before?.date === localDay() && before.occasion === (occasion ?? before.occasion) ? before.ids : undefined;
}
export const noteHung = (occasion: string, ids?: string[]) => keep("start", ids ? { date: localDay(), occasion, ids } : null);

/** Andere kleren, of een oordeel erbij: begin opnieuw met bedenken. */
export const forgetIdeas = () => piles.clear();

async function fill(pile: Pile, wish: Wish, pins: string[]) {
  const { outfits } = await suggestOutfits({ ...wish, pins, today: localDay(), seen: pile.seen, count: 5 });
  // Alles gezien? Dan weer van voren af aan.
  if (outfits.length === 0) pile.seen = [];
  for (const o of outfits) {
    pile.seen.push(keyOf(o.item_ids));
    if (o.feedback) rememberFit(o.item_ids, o.feedback);
  }
  pile.ready.push(...outfits);
}

function pileFor(wish: Wish, pins: string[]) {
  const key = JSON.stringify([wish, [...pins].sort()]), pile = piles.get(key) ?? { ready: [], seen: [] };
  piles.set(key, pile);
  const more = () =>
    (pile.busy ??= fill(pile, wish, pins).finally(() => {
      pile.busy = undefined;
    }));
  return { pile, more };
}

/** Alvast iets bedenken, zodat "Iets anders" straks niet hoeft te wachten. */
export function thinkAhead(wish: Wish, pins: string[] = []) {
  const { pile, more } = pileFor(wish, pins);
  if (pile.ready.length < 2) more().catch(() => undefined);
}

/** De volgende beste outfit rond de vastgespelde stukken; undefined als er met deze kleren niets anders te maken is. now hangt er al. */
export async function nextIdea(wish: Wish, pins: string[], now: string[] | false = false): Promise<Suggested | undefined> {
  const { pile, more } = pileFor(wish, pins);
  const same = now ? keyOf(now) : undefined, fresh = (o: Suggested) => keyOf(o.item_ids) !== same;
  for (let round = 0; round < 2 && !pile.ready.some(fresh); round++) await more();
  const at = pile.ready.findIndex(fresh);
  const idea = at >= 0 ? pile.ready.splice(0, at + 1)[at] : undefined;
  // Alvast de volgende bedenken; mislukt dat, dan merk je het pas als hij echt nodig is.
  if (pile.ready.length < 2) more().catch(() => undefined);
  return idea;
}

