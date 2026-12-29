// Voegt samen wat het netwerk op meerdere foto's van hetzelfde kledingstuk zag.
import { spec } from "./namer.ts";
import type { Scores } from "./net.ts";

/** Compacte, bewaarbare vorm van wat er op een foto te zien was (kansen in plaats van ruwe scores). */
export interface Seen { types: number[]; colors: number[]; patterns: number[]; materials: number[]; embedding: number[]; chroma: number }

const round = (v: number[], d = 1e4) => v.map((x) => Math.round(x * d) / d);
function softmax(x: number[]): number[] {
  const m = Math.max(...x), e = x.map((v) => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

export function toSeen(s: Scores & { chroma: number }): Seen {
  const norm = Math.hypot(...s.embedding) || 1;
  return {
    types: round(softmax(s.types)), colors: round(s.colors.map((v) => 1 / (1 + Math.exp(-v)))), patterns: round(softmax(s.patterns)),
    materials: round(softmax(s.materials)), embedding: round(s.embedding.map((v) => v / norm)), chroma: Math.round(s.chroma * 10) / 10,
  };
}

/** Gemiddelde over de foto's. Foto's waarop geen kleding te zien is, doen alleen mee als er niets anders is. */
export function merge(all: Seen[]): Scores & { chroma: number } {
  const none = spec.types.indexOf("geen_kleding");
  const good = all.filter((s) => s.types[none] < 0.5);
  const use = good.length ? good : all;
  const mean = (pick: (s: Seen) => number[]) => pick(use[0]).map((_, i) => use.reduce((t, s) => t + pick(s)[i], 0) / use.length);
  const log = (p: number[]) => p.map((v) => Math.log(Math.max(v, 1e-5)));
  return {
    types: log(mean((s) => s.types)), patterns: log(mean((s) => s.patterns)), materials: log(mean((s) => s.materials)),
    colors: mean((s) => s.colors).map((v) => { const p = Math.min(0.9999, Math.max(1e-4, v)); return Math.log(p / (1 - p)); }),
    embedding: mean((s) => s.embedding),
    chroma: use.reduce((t, s) => t + s.chroma, 0) / use.length,
  };
}
