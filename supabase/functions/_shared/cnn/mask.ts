// De omtrek van een kledingstuk doorgeven van de ene functie aan de andere: twee bytes per punt.
import type { Mask } from "./net.ts";

const STEPS = 1024, MAX = 32767;

export const packMask = (m: Mask): Int16Array<ArrayBuffer> => Int16Array.from(m.data, (v) => Math.max(-MAX, Math.min(MAX, Math.round(v * STEPS))));

export function unpackMask(body: ArrayBuffer): Mask | undefined {
  const n = Math.sqrt(body.byteLength / 2);
  if (!Number.isInteger(n) || n < 32 || n > 640) return undefined;
  return { n, data: Float32Array.from(new Int16Array(body), (v) => v / STEPS) };
}
