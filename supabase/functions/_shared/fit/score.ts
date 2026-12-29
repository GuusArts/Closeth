// Pasmodel: hoe goed passen kledingstukken bij elkaar? (training: ml/train_outfits.py)
//
// score(outfit) = gemiddelde over alle paren van kleur + patroon + stijl. Omdat het
// een optelsom is, kunnen we precies aanwijzen welk paar en welk aspect telt.
import type { Scores } from "../cnn/net.ts";
import { FLOATS, SPEC } from "./weights.ts";

interface Part {
  name: string; dim: number; proj: number; hidden: number;
  pw: number; pb: number; cat: number; pair: number; hw: number; hb: number; ow: number; ob: number;
}
const spec: { version: number; pairs: number[][]; parts: Part[]; tables: Record<string, number[][]> } = JSON.parse(SPEC);
const f = (() => {
  const s = atob(FLOATS), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return new Float32Array(b.buffer);
})();

const CUT_VERSION = 8;
/** Pasmodel en uitsnede samen: verandert er een, dan bekijken we elke foto nog een keer, op de achtergrond. */
export const FIT_VERSION = spec.version * 100 + CUT_VERSION;
export const FIT_LENGTH = spec.parts.reduce((n, p) => n + p.proj, 0);
const CATEGORIES = ["top", "bottom", "dress", "outerwear", "shoes", "accessory"];

/** Vat samen wat het netwerk zag tot een korte rij getallen die we per stuk bewaren. */
export function fitVector(s: Scores): number[] {
  const color = s.colors.map((v) => 1 / (1 + Math.exp(-v)));
  const top = Math.max(...s.patterns), e = s.patterns.map((v) => Math.exp(v - top)), sum = e.reduce((a, b) => a + b, 0);
  const norm = Math.hypot(...s.embedding) || 1;
  const inputs = [color, e.map((v) => v / sum), s.embedding.map((v) => v / norm * 8)];
  return spec.parts.flatMap((p, k) =>
    Array.from({ length: p.proj }, (_, o) => {
      let v = f[p.pb + o];
      for (let i = 0; i < p.dim; i++) v += f[p.pw + o * p.dim + i] * inputs[k][i];
      return Math.round(v * 1e4) / 1e4;
    })
  );
}

export interface FitItem { category: string | null; fit_vector: number[] | null; fit_version?: number | null }

/** Horen de getallen bij dit pasmodel? Een oudere uitsnede geeft niet: aan de getallen verandert die niets. */
export const sameModel = (i: FitItem) => Math.floor((i.fit_version ?? 0) / 100) === spec.version;
/** Kan dit stuk meedoen in de beoordeling? */
export const canRate = (i: FitItem) =>
  sameModel(i) && i.fit_vector?.length === FIT_LENGTH && CATEGORIES.includes(i.category ?? "");

/** [kleur, patroon, stijl] voor twee stukken. */
export function pairScore(a: FitItem, b: FitItem): number[] {
  const ca = CATEGORIES.indexOf(a.category!), cb = CATEGORIES.indexOf(b.category!);
  let at = 0;
  return spec.parts.map((p) => {
    const n = p.proj, u = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = a.fit_vector![at + i] + f[p.cat + ca * n + i], y = b.fit_vector![at + i] + f[p.cat + cb * n + i];
      u[i] = x * y;
      u[n + i] = Math.abs(x - y);
    }
    at += n;
    let out = f[p.ob];
    for (let h = 0; h < p.hidden; h++) {
      let v = f[p.hb + h] + f[p.pair + spec.pairs[ca][cb] * p.hidden + h];
      for (let i = 0; i < 2 * n; i++) v += f[p.hw + h * 2 * n + i] * u[i];
      if (v > 0) out += f[p.ow + h] * v;
    }
    return out;
  });
}

function percentile(value: number, table: number[]): number {
  let i = table.findIndex((t) => t > value);
  if (i === 0) return 0;
  if (i < 0) i = table.length - 1;
  const lo = table[i - 1], hi = table[i];
  return Math.max(0, Math.min(100, i - 1 + (hi > lo ? (value - lo) / (hi - lo) : 0)));
}

export interface Rating {
  /** 0-100: beter dan zoveel procent van willekeurige combinaties. */
  score: number;
  color: number; pattern: number; style: number;
  pairs: { a: number; b: number; parts: number[] }[];
}

/**
 * Beoordeelt twee of meer stukken; alle stukken moeten canRate zijn.
 * `known` is het oordeel over dezelfde stukken zonder het laatste: die paren hoeven dan niet opnieuw.
 */
export function rate(items: FitItem[], known?: Rating): Rating {
  const pairs: Rating["pairs"] = [], mean = [0, 0, 0], last = items.length - 1;
  for (let a = 0; a < items.length; a++) {
    for (let b = a + 1; b < items.length; b++) {
      if (known && b < last) {
        const p = known.pairs.find((k) => k.a === a && k.b === b);
        if (p && (items[a].category !== items[b].category || items[a].category === "accessory")) pairs.push(p);
        continue;
      }
      // Twee bovenstukken over elkaar komen nauwelijks voor in de trainingsoutfits (3%);
      // daar heeft het model geen mening over, dus dat paar telt niet mee.
      const same = items[a].category === items[b].category && items[a].category !== "accessory";
      if (!same || items.length === 2) pairs.push({ a, b, parts: pairScore(items[a], items[b]) });
    }
  }
  for (const p of pairs) p.parts.forEach((v, k) => (mean[k] += v / pairs.length));
  const t = spec.tables[Math.min(6, Math.max(2, items.length))];
  return {
    score: Math.round(percentile(mean[0] + mean[1] + mean[2], t[3])),
    color: Math.round(percentile(mean[0], t[0])),
    pattern: Math.round(percentile(mean[1], t[1])),
    style: Math.round(percentile(mean[2], t[2])),
    pairs,
  };
}
