// Kleine rekenkern voor de eigen kledingherkenner (MobileNetV3), zonder
// afhankelijkheden. Voert de lagenlijst uit die ml/export.py wegschrijft.
import { FLOATS, SPEC, WEIGHTS_INT8 } from "./weights.ts";

type WeightRef = [offset: number, size: number, scale: number];
interface Dense { in: number; out: number; act: string; w: WeightRef; b: number }
interface Conv extends Dense { op: "conv"; k: number; s: number; dw: boolean }
type Layer =
  | Conv
  | { op: "push" | "pop"; res: boolean }
  | { op: "se"; a: Dense; b: Dense }
  | { op: "pool" }
  | { op: "tap" }
  | (Dense & { op: "fc" });

interface Spec {
  input: number; types: string[]; colors: string[]; patterns: string[]; materials: string[]; layers: Layer[];
  /** Uitknipdeel: bouwt uit de tussenresultaten een masker op. */
  decoder: { side: Conv[]; mix: [Conv, Conv][]; last: Conv } | null;
}
/** Beeld of tussenresultaat: kanalen achter elkaar, vierkant van n bij n. */
interface Tensor { data: Float32Array; c: number; n: number }

export const spec: Spec = JSON.parse(SPEC);

function bytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

let store: { q: Int8Array; f: Float32Array } | undefined;
function weights(d: Dense): { w: Float32Array; b: Float32Array } {
  store ??= { q: new Int8Array(bytes(WEIGHTS_INT8).buffer), f: new Float32Array(bytes(FLOATS).buffer) };
  const [offset, size, scale] = d.w;
  const w = new Float32Array(size);
  const per = size / d.out;
  for (let o = 0; o < d.out; o++) {
    const s = store.f[scale + o];
    for (let i = o * per, e = i + per; i < e; i++) w[i] = store.q[offset + i] * s;
  }
  return { w, b: store.f.subarray(d.b, d.b + d.out) };
}

function activate(x: Float32Array, act: string) {
  if (act === "re") {
    for (let i = 0; i < x.length; i++) if (x[i] < 0) x[i] = 0;
  } else if (act === "hs") {
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      x[i] = v <= -3 ? 0 : v >= 3 ? v : v * (v + 3) / 6;
    }
  }
}

function dense(x: Float32Array, d: Dense): Float32Array {
  const { w, b } = weights(d);
  const y = new Float32Array(d.out);
  for (let o = 0, k = 0; o < d.out; o++) {
    let s = b[o];
    for (let i = 0; i < d.in; i++) s += w[k++] * x[i];
    y[o] = s;
  }
  activate(y, d.act);
  return y;
}

function pointwise(x: Tensor, l: Conv): Tensor {
  const { w, b } = weights(l);
  const size = x.n * x.n, X = x.data;
  const out = new Float32Array(l.out * size);
  for (let o = 0; o < l.out; o++) {
    const y = out.subarray(o * size, (o + 1) * size).fill(b[o]);
    const row = o * l.in;
    let i = 0;
    for (; i + 3 < l.in; i += 4) {
      const w0 = w[row + i], w1 = w[row + i + 1], w2 = w[row + i + 2], w3 = w[row + i + 3];
      const p0 = i * size, p1 = p0 + size, p2 = p1 + size, p3 = p2 + size;
      for (let j = 0; j < size; j++) y[j] += w0 * X[p0 + j] + w1 * X[p1 + j] + w2 * X[p2 + j] + w3 * X[p3 + j];
    }
    for (; i < l.in; i++) {
      const w0 = w[row + i], p0 = i * size;
      for (let j = 0; j < size; j++) y[j] += w0 * X[p0 + j];
    }
  }
  return { data: out, c: l.out, n: x.n };
}

function spatial(x: Tensor, l: Conv): Tensor {
  const { w, b } = weights(l);
  const { k, s } = l, pad = k >> 1, n = x.n, m = Math.floor((n + 2 * pad - k) / s) + 1;
  const out = new Float32Array(l.out * m * m), X = x.data;
  for (let o = 0; o < l.out; o++) {
    const y = out.subarray(o * m * m, (o + 1) * m * m).fill(b[o]);
    const from = l.dw ? o : 0, to = l.dw ? o + 1 : l.in;
    for (let c = from; c < to; c++) {
      const base = c * n * n, kernel = (l.dw ? o : o * l.in + c) * k * k;
      for (let ky = 0; ky < k; ky++) {
        for (let kx = 0; kx < k; kx++) {
          const v = w[kernel + ky * k + kx], dy = ky - pad, dx = kx - pad;
          const x0 = Math.max(0, Math.ceil(-dx / s)), x1 = Math.min(m, Math.floor((n - 1 - dx) / s) + 1);
          for (let yy = 0; yy < m; yy++) {
            const sy = yy * s + dy;
            if (sy < 0 || sy >= n) continue;
            const src = base + sy * n + dx, dst = yy * m;
            for (let xx = x0; xx < x1; xx++) y[dst + xx] += v * X[src + xx * s];
          }
        }
      }
    }
  }
  return { data: out, c: l.out, n: m };
}

function means(x: Tensor): Float32Array {
  const size = x.n * x.n, out = new Float32Array(x.c);
  for (let c = 0; c < x.c; c++) {
    let s = 0;
    for (let i = c * size, e = i + size; i < e; i++) s += x.data[i];
    out[c] = s / size;
  }
  return out;
}

export interface Scores { types: number[]; colors: number[]; patterns: number[]; materials: number[]; embedding: number[]; mask?: Mask }
/** Per punt hoe zeker het bij het kledingstuk hoort (voor sigmoid), vierkant van n bij n. */
export interface Mask { data: Float32Array; n: number }

function double(x: Tensor, plus: Tensor): Tensor {
  const n = x.n * 2, out = new Float32Array(plus.data);
  for (let c = 0; c < x.c; c++) {
    for (let y = 0; y < n; y++) {
      const src = c * x.n * x.n + (y >> 1) * x.n, dst = (c * n + y) * n;
      for (let i = 0; i < n; i++) out[dst + i] += x.data[src + (i >> 1)];
    }
  }
  return { data: out, c: x.c, n };
}

function cut(taps: Tensor[]): Mask | undefined {
  const d = spec.decoder;
  if (!d || taps.length !== d.side.length) return undefined;
  let x = pointwise(taps[4], d.side[4]);
  for (const k of [3, 2, 1, 0]) {
    x = double(x, pointwise(taps[k], d.side[k]));
    for (const l of d.mix[k]) {
      x = l.k === 1 ? pointwise(x, l) : spatial(x, l);
      activate(x.data, l.act);
    }
  }
  const last = pointwise(x, d.last);
  return { data: last.data, n: last.n };
}

/** input: genormaliseerd RGB-beeld (3 x n x n). Geeft ruwe scores per onderdeel. */
export function run(input: Float32Array): Scores {
  let x: Tensor = { data: input, c: 3, n: spec.input };
  let saved: Tensor | undefined;
  let v: Float32Array = new Float32Array();
  let embedding: number[] = [];
  const taps: Tensor[] = [];
  for (const l of spec.layers) {
    switch (l.op) {
      case "conv":
        x = l.k === 1 ? pointwise(x, l) : spatial(x, l);
        activate(x.data, l.act);
        break;
      case "push":
        saved = l.res ? x : undefined;
        break;
      case "pop":
        if (l.res && saved) for (let i = 0; i < x.data.length; i++) x.data[i] += saved.data[i];
        break;
      case "se": {
        const g = dense(dense(means(x), l.a), l.b), size = x.n * x.n;
        for (let c = 0; c < x.c; c++) {
          const f = Math.min(1, Math.max(0, g[c] / 6 + 0.5));
          for (let i = c * size, e = i + size; i < e; i++) x.data[i] *= f;
        }
        break;
      }
      case "tap":
        taps.push({ ...x, data: x.data.slice() });
        break;
      case "pool":
        v = means(x);
        break;
      case "fc":
        if (l.out < 512) embedding = Array.from(v); // de vingerafdruk is de invoer van de laatste laag
        v = dense(v, l);
    }
  }
  const all = Array.from(v);
  const take = (n: number) => all.splice(0, n);
  return {
    types: take(spec.types.length), colors: take(spec.colors.length),
    patterns: take(spec.patterns.length), materials: take(spec.materials.length), embedding,
    mask: cut(taps),
  };
}
