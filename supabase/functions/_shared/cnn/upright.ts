// Welke kant van een kledingstuk is boven? Kleding die op zijn kant of ondersteboven gefotografeerd is, hangt anders
// scheef aan het rek, en het netwerk ziet een gedraaide trui al snel aan voor een jurk of een broek.
//
// Een heel klein eigen netwerk (ml/upright.py): het kijkt naar het uitgeknipte stuk en kiest uit vier standen.
import type { Pixels } from "./image.ts";
import { bank, type Conv, conv, dense, type Mask, type Tensor } from "./net.ts";
import { spin, type Turn } from "./turn.ts";
import { UPRIGHT_FLOATS, UPRIGHT_INT8, UPRIGHT_LAYERS } from "./upright_weights.ts";

const N = 64, weights = bank(UPRIGHT_INT8, UPRIGHT_FLOATS), layers: Conv[] = UPRIGHT_LAYERS;

/** Het stuk zelf, los van de achtergrond, passend in een vierkantje: kleur en doorzichtigheid. */
function piece(photo: Pixels, mask: Mask): Float32Array | undefined {
  const n = mask.n, scale = Math.max(photo.width, photo.height) / n, left = (n - photo.width / scale) / 2, top = (n - photo.height / scale) / 2;
  // Alleen het grootste vlak telt; een tweede stuk of een vlek ernaast zou het midden verschuiven.
  const seen = new Uint8Array(n * n), stack: number[] = [];
  let best = { size: 0, x0: 0, y0: 0, x1: 0, y1: 0, id: 0 }, id = 0;
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || mask.data[s] <= 0) continue;
    const b = { size: 0, x0: n, y0: n, x1: 0, y1: 0, id: ++id };
    seen[s] = Math.min(id, 255);
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!, x = p % n, y = (p - x) / n;
      b.size++;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x + 1); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y + 1);
      for (const q of [x > 0 ? p - 1 : -1, x < n - 1 ? p + 1 : -1, p - n, p + n]) {
        if (q >= 0 && q < seen.length && !seen[q] && mask.data[q] > 0) { seen[q] = seen[s]; stack.push(q); }
      }
    }
    if (b.size > best.size) best = b;
  }
  if (best.size < n * n * 0.02) return undefined;
  const side = Math.max(best.x1 - best.x0, best.y1 - best.y0) * 1.08, ox = (best.x0 + best.x1 - side) / 2, oy = (best.y0 + best.y1 - side) / 2;
  const out = new Float32Array(4 * N * N), step = side / N, q = 3, mine = Math.min(best.id, 255);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let r = 0, g = 0, b = 0, a = 0, k = 0;
      for (let v = 0; v < q; v++) {
        for (let u = 0; u < q; u++) {
          const mx = ox + (x + (u + 0.5) / q) * step, my = oy + (y + (v + 0.5) / q) * step, i = Math.floor(my) * n + Math.floor(mx);
          if (mx < 0 || my < 0 || mx >= n || my >= n) continue;
          const px = Math.floor((mx - left) * scale), py = Math.floor((my - top) * scale);
          if (px < 0 || py < 0 || px >= photo.width || py >= photo.height) continue;
          const o = (py * photo.width + px) * 3;
          r += photo.data[o]; g += photo.data[o + 1]; b += photo.data[o + 2]; k++;
          if (seen[i] === mine) a += 1 / (1 + Math.exp(-mask.data[i]));
        }
      }
      const i = y * N + x, A = a / (q * q);
      if (!A) continue;
      out[i] = (r / k / 255 - 0.5) * A; out[N * N + i] = (g / k / 255 - 0.5) * A; out[2 * N * N + i] = (b / k / 255 - 0.5) * A; out[3 * N * N + i] = A;
    }
  }
  return out;
}

/** Per aantal kwartslagen (met de klok mee) hoe waarschijnlijk het stuk daarmee rechtop komt. undefined: er is te weinig te zien. */
export function uprightChance(photo: Pixels, mask: Mask): number[] | undefined {
  const start = piece(photo, mask);
  if (!start) return undefined;
  // Vier keer kijken, elke keer een slag verder: dat geeft een zekerder antwoord dan een keer.
  const sum = [0, 0, 0, 0];
  for (const k of [0, 1, 2, 3] as Turn[]) {
    let x: Tensor = { data: new Float32Array(start.length), c: 4, n: N };
    for (let c = 0; c < 4; c++) {
      const from = start.subarray(c * N * N, (c + 1) * N * N), to = x.data.subarray(c * N * N, (c + 1) * N * N);
      if (k) spin(from, to, N, N, 1, k);
      else to.set(from);
    }
    for (const l of layers.slice(0, -1)) x = conv(x, l, weights);
    dense(x.data, layers.at(-1)!, weights).forEach((v, i) => (sum[(i + k) % 4] += v / 4));
  }
  const top = Math.max(...sum), e = sum.map((v) => Math.exp(v - top)), all = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / all);
}
