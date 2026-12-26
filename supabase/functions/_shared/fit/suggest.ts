// Bedenkt outfits voor aan het rek: alles wat past bij het weer, de gelegenheid en jouw smaak,
// met het pasmodel als belangrijkste stem. Geen sleutel en geen externe dienst.
import type { FeedbackItem } from "./feedback.ts";
import { canRate, rate } from "./score.ts";

export interface Piece extends FeedbackItem {
  warmth: number | null;
  last_worn?: string | null;
}

export interface Wish {
  occasion?: string;
  /** spring, summer, autumn of winter. */
  season?: string;
  /** Gevoelstemperatuur in graden; gaat voor op het seizoen. */
  temperature?: number;
  wet?: boolean;
  /** Je vroeg er zelf om: dan telt warmte zwaarder dan wat het mooist staat. */
  feel?: "warm" | "luchtig";
  /** Vandaag (jjjj-mm-dd), om net gedragen stukken even over te slaan. */
  today?: string;
  /** Deze stukken blijven hangen; de rest komt eromheen. */
  pins?: string[];
  /** Uit elk van deze rijtjes moet er een bij, bijvoorbeeld al je groene truien. */
  want?: string[][];
  /** Combinaties die je al zag, als gesorteerde id's met komma's ertussen. */
  seen?: string[];
  count?: number;
}

/** Wat je eerder van combinaties vond; undefined = mag nooit samen. */
export type Liking = (ids: string[]) => number | undefined;

const FORMALITY = ["sport", "casual", "smart_casual", "business", "formal"];
const OCCASIONS: [RegExp, number][] = [
  [/sport|gym|hardlop/i, 0],
  [/bruiloft|gala|formeel/i, 4],
  [/werk|kantoor|zakelijk|sollicit/i, 2.6],
  [/date|diner|feest|uit|borrel/i, 2],
];
const NEUTRAL = /zwart|wit|grijs|beige|ecru|creme|crème|navy|donkerblauw|denim|camel|bruin|zand|taupe/i;
const WARMTH: Record<string, number> = { summer: 1.5, spring: 2.5, autumn: 3.5, winter: 4.5 };
const COLD_ONLY = /muts|sjaal|handschoen|want/i, SUN_ONLY = /zonnebril|zonnehoed/i, LAYER = /vest|gilet|blazer/i;

export const signature = (ids: string[]) => [...ids].sort().join(",");

export function suggest(wardrobe: Piece[], wish: Wish, liking: Liking = () => 0): { items: Piece[]; score: number | null }[] {
  const t = wish.temperature;
  const warmth = t !== undefined ? Math.max(1, Math.min(5, 5 - (t - 2) / 6)) : WARMTH[wish.season ?? ""] ?? 3;
  const level = OCCASIONS.find(([re]) => re.test(wish.occasion ?? ""))?.[1] ?? 1.2;
  const cold = t !== undefined ? t < 15 : wish.season === "autumn" || wish.season === "winter";

  /** Hoe goed past dit stuk los bij vandaag? 0 is prima, lager is slechter. */
  const fits = (i: Piece) => {
    const kind = i.subcategory ?? "", formal = FORMALITY.indexOf(i.formality ?? "casual");
    let s = -Math.abs((formal < 0 ? 1 : formal) - level) * 1.8;
    // Een accessoire of schoen maakt je minder warm of koud dan een trui.
    const off = Math.abs((i.warmth ?? 3) - warmth), small = i.category === "accessory" || i.category === "shoes";
    s -= off * (small ? 0.4 : 0.9);
    // Ver ernaast is erger dan een beetje: geen T-shirt als het vriest. Netjes gekleed gaat dat minder op, dan komt er een jas over je overhemd.
    if (!small && (wish.feel || level < 2.5)) s -= Math.max(0, off - 1) ** 2 * (wish.feel ? 1.2 : 0.5);
    if (wish.season && i.seasons.length && !i.seasons.includes(wish.season)) s -= 2;
    if (wish.wet && /sandaal|sandalen|hak|suède|suede/i.test(`${kind} ${i.name ?? ""}`)) s -= 2;
    if (cold && /korte broek|shorts?\b|sandaal|sandalen/i.test(kind)) s -= 4;
    if (!cold && COLD_ONLY.test(kind)) s -= 5;
    if ((level === 0 || warmth < 2) && /laars|laarzen|boots/i.test(kind)) s -= 4;
    if ((cold || wish.wet) && SUN_ONLY.test(kind)) s -= 5;
    // Net gedragen: liever even iets anders. Schoenen en jassen draag je gewoon vaker achter elkaar.
    if (wish.today && i.last_worn && !["shoes", "outerwear"].includes(i.category ?? "")) {
      const days = (Date.parse(wish.today) - Date.parse(i.last_worn)) / 86_400_000;
      if (days >= 0 && days < 5) s -= (5 - days) * 0.5;
    }
    return s;
  };
  // Waar je om vraagt gaat voor op het weer en wat je net droeg.
  const wanted = (wish.want ?? []).map((ids) => ids.filter((id) => wardrobe.some((i) => i.id === id))).filter((ids) => ids.length);
  const asked = new Set(wanted.flat());
  const own = new Map(wardrobe.map((i) => [i.id, asked.has(i.id) ? Math.max(6, fits(i) + 8) : fits(i)]));

  const pins = (wish.pins ?? []).flatMap((id) => wardrobe.find((i) => i.id === id) ?? []);
  const pinned = (...cats: string[]) => pins.find((i) => cats.includes(i.category ?? ""));
  const best = (n: number, ...cats: string[]) =>
    wardrobe.filter((i) => cats.includes(i.category ?? "")).sort((a, b) => own.get(b.id)! - own.get(a.id)!).slice(0, n);

  const total = (items: Piece[]) => {
    const liked = liking(items.map((i) => i.id));
    if (liked === undefined) return { value: -Infinity, score: null };
    const known = items.filter(canRate), score = known.length >= 2 ? rate(known).score : null;
    let value = ((score ?? 45) - 50) / 7 + liked;
    // Vastgepinde stukken heb je zelf gekozen; daar hoeven we niet meer over te oordelen.
    for (const i of items) if (!pins.includes(i)) value += own.get(i.id)!;
    const loud = items.filter((i) => i.pattern && i.pattern !== "solid").length;
    const bright = new Set(items.filter((i) => !NEUTRAL.test(i.primary_color ?? "zwart")).map((i) => i.primary_color)).size;
    return { value: value - Math.max(0, loud - 1) * 1.2 - Math.max(0, bright - 2) * 1.2, score };
  };

  // 1. Basis: een jurk, of een bovenstuk met een broek of rok.
  const top = pinned("top", "dress"), bottom = pinned("bottom");
  // Een vest of blazer is een laag eroverheen, geen los bovenstuk, tenzij er niets anders is.
  const plain = best(26, "top", "dress").filter((i) => !(i.category === "top" && LAYER.test(i.subcategory ?? "")));
  const tops = top ? [top] : (plain.length ? plain : best(26, "top", "dress")).filter((i) => !(bottom && i.category === "dress"));
  const bottoms = bottom ? [bottom] : best(16, "bottom");
  const bases = tops.flatMap((a) => (a.category === "dress" ? [[a]] : bottoms.map((b) => [a, b])));

  // 2. Daar de beste schoenen en, als het koud of nat is, een jas bij.
  const shoe = pinned("shoes"), coat = pinned("outerwear");
  const coatAsked = wardrobe.some((i) => i.category === "outerwear" && asked.has(i.id));
  const shoes = shoe ? [shoe] : best(7, "shoes"), coats = coat ? [coat] : cold || wish.wet || coatAsked ? best(5, "outerwear") : [];
  const rank = <T extends { value: number }>(list: T[]) => list.filter((c) => c.value > -Infinity).sort((a, b) => b.value - a.value);
  const top40 = rank(bases.map((items) => ({ items, ...total(items) }))).slice(0, 36);
  const all = rank(top40.flatMap(({ items }) =>
    (shoes.length ? shoes : [undefined]).flatMap((s) =>
      (coats.length ? coats : [undefined]).map((c) => {
        const worn = [...items, s, c].filter((i): i is Piece => Boolean(i));
        return { items: worn, ...total(worn) };
      })
    )
  ));
  // Wat je vroeg moet er ook echt in zitten, zolang dat samen kan. Een accessoire komt er hieronder nog bij.
  const holds = (items: Piece[], ids: string[]) => items.some((i) => ids.includes(i.id));
  const base = (ids: string[]) => ids.some((id) => wardrobe.find((i) => i.id === id)!.category !== "accessory");
  const dressed = wanted.filter(base).reduce((list, ids) => {
    const some = list.filter((c) => holds(c.items, ids));
    return some.length ? some : list;
  }, all);

  // 3. Een accessoire alleen als de outfit er beter van wordt.
  const extra = pinned("accessory"), rest = pins.filter((i) => ![top, bottom, shoe, coat, extra].includes(i));
  const accs = best(6, "accessory").filter((i) => own.get(i.id)! > -3);
  const seen = new Set(wish.seen), used = new Map<string, number>(), out: { items: Piece[]; score: number | null }[] = [];
  const left = dressed.slice(0, 260), count = wish.count ?? 6;
  const before = (wish.seen ?? []).some((key) => pins.every((p) => key.split(",").includes(p.id)));
  while (out.length < count && left.length) {
    // Steeds de beste, maar liever met stukken die in deze reeks nog niet langskwamen.
    const worth = (c: (typeof left)[number]) => c.value - c.items.reduce((n, i) => n + (pins.includes(i) ? 0 : (used.get(i.id) ?? 0) * (["top", "bottom", "dress"].includes(i.category!) ? 2.2 : 0.8)), 0);
    let k = 0, high = -Infinity;
    left.forEach((c, i) => { const w = worth(c); if (w > high) { high = w; k = i; } });
    const next = left.splice(k, 1)[0];
    let pick = { items: next.items, value: next.value, score: next.score };
    if (extra || rest.length) {
      const items = [...next.items, ...(extra ? [extra] : []), ...rest];
      pick = { items, ...total(items) };
    } else {
      for (const a of accs) {
        const items = [...next.items, a], more = total(items);
        // Zijn eigen minpunten tellen mee, dus hij moet de combinatie echt vooruit helpen.
        if (more.value - (used.get(a.id) ?? 0) * 0.8 > pick.value) pick = { items, ...more };
      }
    }
    const key = signature(pick.items.map((i) => i.id));
    if (pick.value === -Infinity || seen.has(key)) continue;
    // Liever ophouden dan met iets komen dat echt niet past. Bij een vastgespeld stuk ligt de lat
    // lager, want dat heb je zelf gekozen, en het allereerste voorstel ermee mag altijd.
    if ((out.length || before) && (pick.score ?? 50) < (pins.length || wanted.length ? 25 : 50)) continue;
    seen.add(key);
    pick.items.forEach((i) => used.set(i.id, (used.get(i.id) ?? 0) + 1));
    out.push({ items: pick.items, score: pick.score });
  }
  return out;
}
