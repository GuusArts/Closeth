// Zet de meting van het pasmodel om in leesbare feedback.
//
// Elke zin steunt op een gemeten waarde of op een kenmerk uit je kast; er komt geen
// taalmodel aan te pas, dus er kan niets verzonnen worden.
import { plainName } from "../names.ts";
import { readTitle } from "../title.ts";
import { canRate, type FitItem, rate, type Rating } from "./score.ts";

export interface FeedbackItem extends FitItem {
  id: string; name: string | null; subcategory: string | null; primary_color: string | null; pattern: string | null;
  seasons: string[]; formality: string | null; owned?: boolean; shop_title?: string | null; in_wash?: boolean;
}
export interface Swap { remove_id: string; add_id: string; add_name: string; score: number }
export interface Feedback {
  score: number; verdict: string; text: string;
  color: number; pattern: number; style: number;
  good: string[]; improve: string[];
  weakest_id: string | null; swap: Swap | null;
  /** De draad: hoe strak elk paar aan elkaar zit, 0-100. */
  pairs: { a_id: string; b_id: string; score: number }[];
}

const PATTERN: Record<string, string> = {
  striped: "strepen", checked: "ruiten", floral: "bloemen", graphic: "opdruk", animal: "dierenprint", dotted: "stippen",
  camouflage: "camouflage", other: "patroon",
};
const FORMALITY = ["sport", "casual", "smart_casual", "business", "formal"];
const FORMALITY_LABEL = ["sportief", "casual", "smart casual", "zakelijk", "formeel"];
const SEASON: Record<string, string> = { spring: "de lente", summer: "de zomer", autumn: "de herfst", winter: "de winter" };

const own = (i: FeedbackItem) => {
  const n = plainName(i);
  return `${i.owned === false ? "de" : "je"} ${/^[A-Z][a-zà-ÿ]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n}`;
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function verdict(score: number): string {
  return score >= 80 ? "Past heel goed" : score >= 60 ? "Past goed" : score >= 40 ? "Kan prima" : score >= 20 ? "Kan beter" : "Past niet goed";
}

/** Beste ruil: hetzelfde soort stuk uit je kast dat de outfit duidelijk beter maakt. */
export function bestSwap(items: FeedbackItem[], wardrobe: FeedbackItem[], now: number, keepId?: string): Swap | null {
  let best: Swap | null = null;
  const inside = new Set(items.map((i) => i.id));
  items.forEach((old, k) => {
    if (old.id === keepId) return;
    for (const w of wardrobe) {
      if (inside.has(w.id) || w.in_wash || w.category !== old.category || !canRate(w)) continue;
      if (old.seasons.length && w.seasons.length && !w.seasons.some((s) => old.seasons.includes(s))) continue;
      const score = rate(items.map((i, n) => (n === k ? w : i))).score;
      if (score >= now + 10 && score > (best?.score ?? 0)) {
        best = { remove_id: old.id, add_id: w.id, add_name: plainName(w), score };
      }
    }
  });
  return best;
}

/** Wat er nog bij kan (laag, jas of accessoire), met de score die de outfit dan krijgt. Beste eerst. */
export function additions(items: FeedbackItem[], wardrobe: FeedbackItem[], limit = 60): { id: string; score: number }[] {
  const inside = new Set(items.map((i) => i.id)), known = rate(items);
  return wardrobe
    .filter((w) => !inside.has(w.id) && !w.in_wash && ["accessory", "top", "outerwear"].includes(w.category ?? "") && canRate(w))
    .map((w) => ({ id: w.id, score: rate([...items, w], known).score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function extreme(r: Rating, part: number, highest: boolean) {
  return [...r.pairs].sort((x, y) => (highest ? y.parts[part] - x.parts[part] : x.parts[part] - y.parts[part]))[0];
}

export function feedback(items: FeedbackItem[], wardrobe: FeedbackItem[] = []): Feedback {
  const r = rate(items), good: string[] = [], improve: string[] = [];
  // Staat de kleur al in de naam ("rode trui"), dan niet nog eens noemen.
  const named = (i: FeedbackItem) => plainName(i).toLowerCase().includes((i.primary_color ?? "").replace("rood", "rode").slice(0, 3));
  const tone = (i: FeedbackItem) => (i.primary_color && !named(i) ? `het ${i.primary_color} van ${own(i)}` : own(i));

  // Kleur
  if (r.color >= 60) {
    const p = extreme(r, 0, true), a = items[p.a], b = items[p.b];
    good.push(a.primary_color && a.primary_color === b.primary_color
      ? `De kleuren werken goed samen: ${own(a)} en ${own(b)} zijn allebei ${a.primary_color}.`
      : `De kleuren werken goed samen, vooral ${tone(a)} met ${tone(b)}.`);
  } else if (r.color < 35) {
    const p = extreme(r, 0, false);
    improve.push(`De kleuren zijn een minder gebruikelijke combinatie, vooral ${tone(items[p.a])} met ${tone(items[p.b])}.`);
  }

  // Patroon: alleen iets zeggen als er een patroon is.
  // Bij een winkelstuk telt alleen wat de winkel zelf in de naam zet; het netwerk ziet op een gladde foto soms iets wat er niet is.
  const printed = items.filter((i) => i.pattern && i.pattern !== "solid" && (!i.shop_title || readTitle(i.shop_title).pattern === i.pattern));
  if (printed.length >= 2 && r.pattern < 40) {
    improve.push(`Meerdere patronen maken het druk: ${printed.slice(0, 2).map((i) => `${PATTERN[i.pattern!] ?? "patroon"} op ${own(i)}`).join(" en ")}.`);
  } else if (printed.length === 1 && r.pattern >= 50) {
    good.push(`Alleen ${own(printed[0])} heeft een patroon; de rest is effen en houdt het rustig.`);
  }

  // Stijl
  if (r.style >= 65) good.push("Qua soort en stijl horen deze stukken bij elkaar.");
  else if (r.style < 35) {
    const p = extreme(r, 2, false);
    improve.push(`Qua stijl liggen ${own(items[p.a])} en ${own(items[p.b])} het verst uit elkaar.`);
  }

  // Welk stuk trekt de score omlaag? Alleen noemen als weglaten echt scheelt.
  let weakest: FeedbackItem | null = null;
  if (items.length >= 3) {
    const without = items.map((_, k) => rate(items.filter((_, n) => n !== k)).score);
    const k = without.indexOf(Math.max(...without));
    if (without[k] >= r.score + 8) {
      weakest = items[k];
      improve.push(`${cap(own(weakest))} past het minst bij de rest.`);
    }
  }

  // Controles op je eigen kenmerken; staan los van het model.
  const levels = items.map((i) => FORMALITY.indexOf(i.formality ?? "")).map((v, k) => ({ v, k })).filter((x) => x.v >= 0).sort((a, b) => a.v - b.v);
  if (levels.length >= 2) {
    const lo = levels[0], hi = levels[levels.length - 1];
    if (hi.v - lo.v >= 2) improve.push(`${cap(own(items[lo.k]))} is ${FORMALITY_LABEL[lo.v]}, terwijl ${own(items[hi.k])} ${FORMALITY_LABEL[hi.v]} is.`);
  }
  outer: for (const a of items) {
    for (const b of items) {
      if (a.seasons.length && b.seasons.length && !a.seasons.some((s) => b.seasons.includes(s))) {
        improve.push(`${cap(own(a))} is meer voor ${SEASON[a.seasons[0]] ?? "een ander seizoen"}, ${own(b)} voor ${SEASON[b.seasons[0]] ?? "een ander seizoen"}.`);
        break outer;
      }
    }
  }

  const swap = bestSwap(items, wardrobe, r.score);
  const parts = [`${verdict(r.score)}: ${r.score} van 100.`, ...good, ...improve];
  if (good.length + improve.length === 0) parts.push("Niets springt eruit, positief of negatief: een neutrale combinatie.");
  if (swap) {
    const old = items.find((i) => i.id === swap.remove_id)!, add = wardrobe.find((i) => i.id === swap.add_id)!;
    parts.push(`Tip: ruil ${own(old)} voor ${own(add)}, dan wordt het ${swap.score}.`);
  }
  return {
    score: r.score, verdict: verdict(r.score), text: parts.join(" "), color: r.color, pattern: r.pattern, style: r.style,
    good, improve, weakest_id: weakest?.id ?? null, swap,
    pairs: r.pairs.map((p) => ({ a_id: items[p.a].id, b_id: items[p.b].id, score: rate([items[p.a], items[p.b]]).score })),
  };
}
