// Een foto of omtrek een of meer kwartslagen draaien. Los van het netwerk, zodat cut-photo dat niet hoeft te laden.
import type { Pixels } from "./image.ts";
import type { Mask } from "./net.ts";

/** Zoveel kwartslagen met de klok mee staat iets gedraaid, of moet het nog. */
export type Turn = 0 | 1 | 2 | 3;

/** Kwartslagen met de klok mee, voor een beeld met c getallen per punt. */
export function spin<T extends Uint8Array | Float32Array>(from: T, to: T, w: number, h: number, c: number, turn: Turn): T {
  const wide = turn % 2 ? h : w;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const X = turn === 1 ? h - 1 - y : turn === 2 ? w - 1 - x : y, Y = turn === 1 ? x : turn === 2 ? h - 1 - y : w - 1 - x;
      const a = (y * w + x) * c, b = (Y * wide + X) * c;
      for (let k = 0; k < c; k++) to[b + k] = from[a + k];
    }
  }
  return to;
}

export function turnPhoto(p: Pixels, turn: Turn): Pixels {
  if (!turn) return p;
  const data = spin(p.data, new Uint8Array(p.width * p.height * 3), p.width, p.height, 3, turn);
  return turn % 2 ? { width: p.height, height: p.width, data } : { ...p, data };
}
export const turnMask = (m: Mask, turn: Turn): Mask => (turn ? { n: m.n, data: spin(m.data, new Float32Array(m.data.length), m.n, m.n, 1, turn) } : m);
