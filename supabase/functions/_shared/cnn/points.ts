// Zoekt de herkenningspunten van een kledingstuk: hals, schouders, boorden, zoom, taille en pijpen.
// Hetzelfde kleine netwerk als de 3D-kleermaker gebruikt (ml/tailor), op de rekenkern van de herkenner.
import { bank, type Conv, conv, dense, type Tensor } from "./net.ts";
// Van GitHub en niet uit deze map: te groot om te uploaden. Opnieuw getraind? Zie ml/README.md, "Online zetten".
import { POINTS_CONV, POINTS_FLOATS, POINTS_INT8, POINTS_NAMES } from "https://raw.githubusercontent.com/GuusArts/Closeth/c498c406f347bbbebff72de23fdb0a442ed78e25/supabase/functions/_shared/cnn/points_weights.ts";

export type Point = [x: number, y: number];
export interface Found {
  /** 0 = bovenstuk of jurk, 1 = broek, 2 = rok */
  chance: number[];
  sleeves: number;
  at: Record<string, Point>;
  /** Hoe ver twee kijkjes (gewoon en gespiegeld) uit elkaar liggen, als deel van het stuk: klein is zeker. */
  doubt: Record<string, number>;
}

const N = 128;
const weights = bank(POINTS_INT8, POINTS_FLOATS);
const layers: Conv[] = [];
{
  let q = 0, f = 0;
  for (const [i, o, k, s, , relu] of POINTS_CONV) {
    const size = i * o * k * k;
    layers.push({ in: i, out: o, k, s, dw: false, act: relu ? "re" : "", w: [q, size, f], b: f + o });
    q += size;
    f += 2 * o;
  }
}

function add(a: Tensor, b: Tensor): Tensor {
  for (let i = 0; i < a.data.length; i++) a.data[i] += b.data[i];
  return a;
}
function relu(x: Tensor): Tensor {
  for (let i = 0; i < x.data.length; i++) if (x.data[i] < 0) x.data[i] = 0;
  return x;
}
function double(x: Tensor): Tensor {
  const n = x.n * 2, data = new Float32Array(x.c * n * n);
  for (let c = 0; c < x.c; c++) {
    for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) data[(c * n + y) * n + i] = x.data[(c * x.n + (y >> 1)) * x.n + (i >> 1)];
  }
  return { data, c: x.c, n };
}

function forward(input: Float32Array) {
  let k = 0;
  const step = (x: Tensor) => conv(x, layers[k++], weights);
  const block = (x: Tensor) => relu(add(step(step(x)), x));
  const a = block(step({ data: input, c: 4, n: N })), b = block(block(step(a))), c = block(block(step(b))), e = block(block(step(c)));
  const size = e.n * e.n, mean = new Float32Array(e.c);
  for (let i = 0; i < e.c; i++) {
    let s = 0;
    for (let j = 0; j < size; j++) s += e.data[i * size + j];
    mean[i] = s / size;
  }
  const whole = dense(mean, layers[k++], weights), kind = dense(mean, layers[k++], weights);
  for (let i = 0; i < e.c; i++) if (whole[i] > 0) for (let j = 0; j < size; j++) e.data[i * size + j] += whole[i];
  let y = block(add(double(step(e)), c));
  y = double(step(y));
  y = block(add(y, step(b)));
  y = double(step(y));
  y = block(add(y, step(a)));
  const heat = step(y), M = heat.n;
  const points = POINTS_NAMES.map((_, i): Point => {
    const o = i * M * M;
    let top = -Infinity, at = 0;
    for (let j = 0; j < M * M; j++) if (heat.data[o + j] > top) { top = heat.data[o + j]; at = j; }
    // Zwaartepunt rond de top: nauwkeuriger dan een vakje.
    const px = at % M, py = (at - px) / M;
    let s = 0, sx = 0, sy = 0;
    for (let v = Math.max(0, py - 3); v <= Math.min(M - 1, py + 3); v++) {
      for (let u = Math.max(0, px - 3); u <= Math.min(M - 1, px + 3); u++) {
        const p = Math.exp(heat.data[o + v * M + u] - top);
        s += p; sx += p * u; sy += p * v;
      }
    }
    return [(sx / s + 0.5) / M, (sy / s + 0.5) / M];
  });
  return { points, kind };
}

const other = POINTS_NAMES.map((n) => {
  const last = n.at(-1), swap = last === "L" ? "R" : last === "R" ? "L" : "";
  return swap ? POINTS_NAMES.indexOf(n.slice(0, -1) + swap) : POINTS_NAMES.indexOf(n);
});

/** px: rood, groen, blauw, doorzichtigheid; box: waar het stuk ligt. */
export function findPoints(px: Uint8Array, width: number, height: number, stride: number, box: { x0: number; y0: number; x1: number; y1: number }): Found {
  const long = Math.max(box.x1 - box.x0, box.y1 - box.y0), side = long * 1.07, line = stride + width * 4;
  const ox = (box.x0 + box.x1) / 2 - side / 2, oy = (box.y0 + box.y1) / 2 - side / 2, s = side / N, q = Math.max(1, Math.round(s * 0.6));
  const input = new Float32Array(4 * N * N), flip = new Float32Array(4 * N * N), Z = N * N;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let v = 0; v < q; v++) {
        for (let u = 0; u < q; u++) {
          const X = Math.floor(ox + (x + (u + 0.5) / q) * s), Y = Math.floor(oy + (y + (v + 0.5) / q) * s);
          if (X < 0 || Y < 0 || X >= width || Y >= height) continue;
          const i = Y * line + stride + X * 4, w = px[i + 3];
          r += px[i] * w; g += px[i + 1] * w; b += px[i + 2] * w; a += w;
        }
      }
      const A = a / (q * q * 255), i = y * N + x, j = y * N + N - 1 - x;
      const c = A > 0.3 ? [r / a / 255 - 0.5, g / a / 255 - 0.5, b / a / 255 - 0.5, A] : [0, 0, 0, A];
      for (let k = 0; k < 4; k++) input[k * Z + i] = flip[k * Z + j] = c[k];
    }
  }
  const one = forward(input), two = forward(flip), at: Found["at"] = {}, doubt: Found["doubt"] = {};
  POINTS_NAMES.forEach((name, i) => {
    const p = one.points[i], m = two.points[other[i]], x = 1 - m[0];
    at[name] = [ox + (p[0] + x) / 2 * side, oy + (p[1] + m[1]) / 2 * side];
    doubt[name] = Math.hypot(p[0] - x, p[1] - m[1]) / 2 * side / long;
  });
  const kind = Array.from(one.kind, (v, i) => (v + two.kind[i]) / 2);
  return { chance: kind.slice(0, 3), sleeves: kind[3], at, doubt };
}
