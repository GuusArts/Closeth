// Zet elk stuk in hetzelfde licht. Strijken haalt het licht van de foto eruit; hier komt voor alle stukken één en dezelfde
// lamp terug: van boven, zacht. De rand rondt af naar hoe dik de stof is, dus een donsjas bolt en een overhemd blijft plat.
import type { Picture } from "./straighten.ts";

/** body: 0-1, uit CARE (fabric.ts). */
export function light(p: Picture, body: number) {
  const { raw, width: w, height: h } = p, line = 1 + w * 4, Q = 4, W = Math.ceil(w / Q), H = Math.ceil(h / Q);
  let a = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = raw[Math.min(h - 1, y * Q + 2) * line + 4 + Math.min(w - 1, x * Q + 2) * 4] / 255;
  const r = Math.max(1, Math.round(Math.sqrt(w * h) / Q * (0.006 + 0.014 * body)));
  // Drie keer een lopend gemiddelde is zo goed als een vloeiende waas.
  for (let round = 0; round < 3; round++) for (const step of [1, W]) {
    const b = new Float32Array(W * H), n = step === 1 ? W : H, lines = step === 1 ? H : W, next = step === 1 ? W : 1;
    for (let q = 0; q < lines; q++) {
      let s = 0;
      for (let i = -r; i < n; i++) {
        if (i + r < n) s += a[q * next + (i + r) * step];
        if (i - r - 1 >= 0) s -= a[q * next + (i - r - 1) * step];
        if (i >= 0) b[q * next + i * step] = s / (2 * r + 1);
      }
    }
    a = b;
  }
  const deep = 0.16 + 0.3 * body, top = (0.1 + 0.16 * body) * r;
  const lamp = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, rim = Math.max(0, 1 - a[i]), slope = a[Math.min(H - 1, y + 1) * W + x] - a[Math.max(0, y - 1) * W + x];
    lamp[i] = 1 - deep * rim * rim * 2 + top * slope * 1.5;
  }
  for (let y = 0; y < h; y++) {
    const v = Math.max(0, Math.min(H - 1.001, (y - 2) / Q)), j = v | 0, fv = v - j;
    for (let x = 0; x < w; x++) {
      const o = y * line + 1 + x * 4;
      if (!raw[o + 3]) continue;
      const u = Math.max(0, Math.min(W - 1.001, (x - 2) / Q)), i = j * W + (u | 0), fu = u - (u | 0);
      const f = (lamp[i] * (1 - fu) + lamp[i + 1] * fu) * (1 - fv) + (lamp[i + W] * (1 - fu) + lamp[i + W + 1] * fu) * fv;
      for (let k = 0; k < 3; k++) raw[o + k] = Math.min(255, raw[o + k] * f + 0.5);
    }
  }
}
