// Haalt weg wat je met je vinger van een uitsnede veegt: een sok in een schoen, een hand, een donker hoekje.
// Leest alleen onze eigen uitsneden (cutout.ts): WebP, of van eerder een PNG met 8 bits RGBA, zonder tussenlijntjes.
import { isWebp, readWebp } from "./webp.ts";

/** Een veeg: hoe dik, en langs welke punten (x, y, x, y, ...). Alles gemeten in breedtes van de uitsnede. */
export interface Stroke { r: number; at: number[] }
/** raw: elke rij begint met een byte die niet meetelt (bij PNG het filter), net als in cutout.ts. */
export interface Sheet { raw: Uint8Array; width: number; height: number }

const MAX_STROKES = 80, MAX_NUMBERS = 8000;
export const isStrokes = (v: unknown): v is Stroke[] =>
  Array.isArray(v) && v.length > 0 && v.length <= MAX_STROKES && v.reduce((n, s) => n + (s?.at?.length ?? 0), 0) <= MAX_NUMBERS &&
  v.every((s) => typeof s?.r === "number" && s.r > 0.002 && s.r < 0.3 && Array.isArray(s.at) && s.at.length >= 2 && s.at.length % 2 === 0 && s.at.every((n: unknown) => typeof n === "number" && Math.abs(n) < 20));

/** undefined als dit geen uitsnede van ons is. */
export async function readCutout(png: Uint8Array): Promise<Sheet | undefined> {
  if (isWebp(png)) return readWebp(png).catch(() => undefined);
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (png.length < 45 || view.getUint32(0) !== 0x89504e47) return undefined;
  const width = view.getUint32(16), height = view.getUint32(20), body: Uint8Array[] = [];
  if (png[24] !== 8 || png[25] !== 6 || png[28] !== 0 || width * height > 4_000_000) return undefined;
  for (let at = 8; at + 12 <= png.length;) {
    const size = view.getUint32(at), type = view.getUint32(at + 4);
    if (type === 0x49444154) body.push(png.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = new Uint8Array(await new Response(new Blob(body as BlobPart[]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()), line = 1 + width * 4;
  if (raw.length !== line * height) return undefined;
  for (let a = 0; a < raw.length; a += line) {
    if (raw[a] === 2 && a) for (let i = a + 1; i < a + line; i++) raw[i] += raw[i - line];
    else if (raw[a] !== 0 && raw[a] !== 2) return undefined;
  }
  return { raw, width, height };
}

/** Middelt over een vierkant van 2r+1; twee keer achter elkaar geeft een mooie zachte rand. */
function blur(v: Float32Array, w: number, h: number, r: number): Float32Array {
  const out = new Float32Array(v.length), size = 2 * r + 1;
  const pass = (from: Float32Array, to: Float32Array, lines: number, n: number, step: number, next: number) => {
    for (let l = 0; l < lines; l++) {
      const o = l * next, at = (i: number) => from[o + Math.max(0, Math.min(n - 1, i)) * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) { to[o + i * step] = sum / size; sum += at(i + r + 1) - at(i - r); }
    }
  };
  pass(v, out, h, w, 1, w);
  const done = new Float32Array(v.length);
  pass(out, done, w, h, w, 1);
  return done;
}

/** Veegt, en snijdt de uitsnede weer strak af. undefined als er bijna niets over zou blijven. */
export function wipe({ raw, width: w, height: h }: Sheet, strokes: Stroke[]): Sheet | undefined {
  const line = 1 + w * 4, gone = new Float32Array(w * h);
  for (const { r: thick, at } of strokes) {
    const r = Math.max(1, thick * w);
    for (let k = 0; k < Math.max(2, at.length - 2); k += 2) {
      const ax = at[k] * w, ay = at[k + 1] * w, bx = (at[k + 2] ?? at[k]) * w, by = (at[k + 3] ?? at[k + 1]) * w, dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy || 1;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + r)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - r)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + r));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const t = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / long)), ex = x + 0.5 - ax - t * dx, ey = y + 0.5 - ay - t * dy;
          if (ex * ex + ey * ey <= r * r) gone[y * w + x] = 1;
        }
      }
    }
  }
  // De ribbels van losse vegen strijken we glad.
  const soft = Math.max(1, Math.round(w * 0.006)), edge = blur(blur(gone, w, h, soft), w, h, soft);
  let before = 0, after = 0;
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < alpha.length; i++) {
    const was = raw[((i / w) | 0) * line + 1 + (i % w) * 4 + 3], t = Math.max(0, Math.min(1, (edge[i] - 0.35) / 0.3));
    alpha[i] = Math.round(was * (1 - t * t * (3 - 2 * t)));
    before += was; after += alpha[i];
  }
  if (after < before * 0.04) return undefined;
  // Kruimels die door het vegen losraakten, gaan mee weg.
  const seen = new Uint8Array(w * h), few = before / 255 * 0.012;
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || alpha[s] < 24) continue;
    const blob = [s];
    let loose = false;
    seen[s] = 1;
    for (let k = 0; k < blob.length; k++) {
      const p = blob[k], x = p % w;
      if (edge[p] > 0.02) loose = true;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < seen.length && !seen[q] && alpha[q] >= 24) { seen[q] = 1; blob.push(q); }
    }
    if (loose && blob.length < few) for (const p of blob) alpha[p] = 0;
  }
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let i = 0; i < alpha.length; i++) if (alpha[i] > 8) { const x = i % w, y = (i - x) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < x0) return undefined;
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(w - 1, x1 + 1); y1 = Math.min(h - 1, y1 + 1);
  const width = x1 - x0 + 1, height = y1 - y0 + 1, out = new Uint8Array(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y + y0) * line + 1 + (x + x0) * 4, to = y * (1 + width * 4) + 1 + x * 4, a = alpha[(y + y0) * w + x + x0];
      if (!a) continue;
      out[to] = raw[from]; out[to + 1] = raw[from + 1]; out[to + 2] = raw[from + 2]; out[to + 3] = a;
    }
  }
  return { raw: out, width, height };
}
