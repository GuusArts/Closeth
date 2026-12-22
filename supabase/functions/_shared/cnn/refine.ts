// Werkt het masker van het netwerk bij aan de hand van de foto zelf.
//
// Het netwerk zegt grof waar het kledingstuk ligt. Uit de zekere delen leren we welke
// kleuren bij dit kledingstuk horen en welke bij de ondergrond; twijfelgevallen gaan
// mee met hun kleur en met buren die er hetzelfde uitzien. Dat gebeurt op dubbele
// scherpte, dus de rand wordt ook fijner.
import type { Pixels } from "./image.ts";
import type { Mask } from "./net.ts";

const BINS = 12, ROUNDS = 6;

/** own, tint, pull: hoe zwaar het netwerk, de kleur en de buren meetellen. */
export function refine(photo: Pixels, mask: Mask, own = 0.9, tint = 0.4, pull = 1): Mask {
  const m = mask.n, n = m * 2, scale = Math.max(photo.width, photo.height) / n;
  const left = (n - photo.width / scale) / 2, top = (n - photo.height / scale) / 2;
  const rgb = new Float32Array(n * n * 3), inside = new Uint8Array(n * n), z = new Float32Array(n * n);

  // Foto verkleinen (gemiddelde per vakje) en het masker vloeiend vergroten.
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const mx = Math.min(m - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), my = Math.min(m - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const ix = Math.min(m - 2, mx | 0), iy = Math.min(m - 2, my | 0), fx = mx - ix, fy = my - iy, d = mask.data, o = iy * m + ix;
      z[i] = (d[o] * (1 - fx) + d[o + 1] * fx) * (1 - fy) + (d[o + m] * (1 - fx) + d[o + m + 1] * fx) * fy;
      const x0 = Math.max(0, Math.round((x - left) * scale)), x1 = Math.min(photo.width, Math.round((x + 1 - left) * scale));
      const y0 = Math.max(0, Math.round((y - top) * scale)), y1 = Math.min(photo.height, Math.round((y + 1 - top) * scale));
      if (x1 <= x0 || y1 <= y0) continue;
      let r = 0, g = 0, b = 0, c = 0;
      for (let py = y0; py < y1; py += 2) for (let px = x0; px < x1; px += 2) {
        const p = (py * photo.width + px) * 3;
        r += photo.data[p]; g += photo.data[p + 1]; b += photo.data[p + 2]; c++;
      }
      inside[i] = 1;
      rgb[i * 3] = r / c; rgb[i * 3 + 1] = g / c; rgb[i * 3 + 2] = b / c;
    }
  }

  // Kleurverdeling van zekere kleding en zekere ondergrond.
  const bin = (i: number) => {
    const q = (v: number) => Math.min(BINS - 1, (v * BINS / 256) | 0);
    return (q(rgb[i * 3]) * BINS + q(rgb[i * 3 + 1])) * BINS + q(rgb[i * 3 + 2]);
  };
  const size = BINS ** 3, on = new Float32Array(size), off = new Float32Array(size);
  let nOn = 0, nOff = 0;
  for (let i = 0; i < n * n; i++) {
    if (!inside[i]) continue;
    if (z[i] > 2.5) { on[bin(i)]++; nOn++; } else if (z[i] < -2.5) { off[bin(i)]++; nOff++; }
  }
  if (nOn < 300 || nOff < 300) return { data: z, n };
  const smooth = (h: Float32Array) => {
    for (const step of [1, BINS, BINS * BINS]) {
      const old = h.slice();
      for (let i = 0; i < size; i++) {
        const k = Math.floor(i / step) % BINS;
        h[i] = old[i] * 0.6 + (k > 0 ? old[i - step] : old[i]) * 0.2 + (k < BINS - 1 ? old[i + step] : old[i]) * 0.2;
      }
    }
  };
  smooth(on); smooth(off);

  const base = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    if (!inside[i]) { base[i] = -8; continue; }
    const b = bin(i), c = Math.log((on[b] / nOn + 2e-4) / (off[b] / nOff + 2e-4));
    base[i] = Math.max(-6, Math.min(6, z[i])) * own + Math.max(-3, Math.min(3, c)) * tint;
  }

  // Buren die op elkaar lijken, trekken elkaar mee.
  const right = new Float32Array(n * n), down = new Float32Array(n * n);
  const alike = (i: number, j: number) => {
    const r = rgb[i * 3] - rgb[j * 3], g = rgb[i * 3 + 1] - rgb[j * 3 + 1], b = rgb[i * 3 + 2] - rgb[j * 3 + 2];
    return 0.15 + 1.35 * Math.exp(-(r * r + g * g + b * b) / 500);
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (x < n - 1) right[i] = alike(i, i + 1);
    if (y < n - 1) down[i] = alike(i, i + n);
  }
  let q = base.slice();
  const t = new Float32Array(n * n);
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 0; i < n * n; i++) t[i] = Math.max(-1, Math.min(1, q[i] / 2.5));
    const next = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      next[i] = base[i] + pull * ((x > 0 ? right[i - 1] * t[i - 1] : 0) + (x < n - 1 ? right[i] * t[i + 1] : 0) +
        (y > 0 ? down[i - n] * t[i - n] : 0) + (y < n - 1 ? down[i] * t[i + n] : 0));
    }
    q = next;
  }
  return { data: q, n };
}
