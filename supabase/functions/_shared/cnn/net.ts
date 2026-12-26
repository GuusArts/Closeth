// Kleine rekenkern voor de eigen kledingherkenner (MobileNetV3), zonder
// afhankelijkheden. Voert de lagenlijst uit die ml/export.py wegschrijft.
import { pointwiseFast, spatialFast } from "./kernel.ts";
// Van GitHub en niet uit deze map: te groot om te uploaden. Opnieuw getraind? Zie ml/README.md, "Online zetten".
import { FLOATS, SPEC, WEIGHTS_INT8 } from "https://raw.githubusercontent.com/GuusArts/Closeth/c498c406f347bbbebff72de23fdb0a442ed78e25/supabase/functions/_shared/cnn/weights.ts";

type WeightRef = [offset: number, size: number, scale: number];
export interface Dense { in: number; out: number; act: string; w: WeightRef; b: number }
export interface Conv extends Dense { k: number; s: number; dw: boolean }
type Layer =
  | (Conv & { op: "conv" })
  | { op: "push" | "pop"; res: boolean }
  | { op: "se"; a: Dense; b: Dense }
  | { op: "pool" }
  | { op: "tap" }
  | (Dense & { op: "fc" });

interface Spec {
  input: number; types: string[]; colors: string[]; patterns: string[]; materials: string[]; layers: Layer[];
}
/** Beeld of tussenresultaat: kanalen achter elkaar, vierkant van n bij n. */
export interface Tensor { data: Float32Array; c: number; n: number }

export const spec: Spec = JSON.parse(SPEC);

export function bytes(b64: string): Uint8Array {
  // Ingebouwd waar dat kan; anders zelf, in blokken van vier tekens (sneller dan atob bij megabytes).
  const native = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array }).fromBase64;
  if (native) return native.call(Uint8Array, b64);
  const text = new TextEncoder().encode(b64), code = new Uint8Array(128);
  for (let i = 0; i < 64; i++) code["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".charCodeAt(i)] = i;
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0, out = new Uint8Array(text.length / 4 * 3 - pad);
  for (let i = 0, o = 0; i < text.length; i += 4) {
    const v = code[text[i]] << 18 | code[text[i + 1]] << 12 | code[text[i + 2]] << 6 | code[text[i + 3]];
    out[o++] = v >> 16; out[o++] = v >> 8; out[o++] = v;
  }
  return out;
}

/** Gewichten van een netwerk: 8 bits per getal, met een schaal per kanaal. */
export type Bank = (d: Dense) => { w: Float32Array; b: Float32Array };
export function bank(int8: string, floats: string): Bank {
  let store: { q: Int8Array; f: Float32Array } | undefined;
  return (d) => {
    store ??= { q: new Int8Array(bytes(int8).buffer), f: new Float32Array(bytes(floats).buffer) };
    const [offset, size, scale] = d.w;
    const w = new Float32Array(size);
    const per = size / d.out;
    for (let o = 0; o < d.out; o++) {
      const s = store.f[scale + o];
      for (let i = o * per, e = i + per; i < e; i++) w[i] = store.q[offset + i] * s;
    }
    return { w, b: store.f.subarray(d.b, d.b + d.out) };
  };
}
const main = bank(WEIGHTS_INT8, FLOATS);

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

export function dense(x: Float32Array, d: Dense, from: Bank): Float32Array {
  const { w, b } = from(d);
  const y = new Float32Array(d.out);
  for (let o = 0, k = 0; o < d.out; o++) {
    let s = b[o];
    for (let i = 0; i < d.in; i++) s += w[k++] * x[i];
    y[o] = s;
  }
  activate(y, d.act);
  return y;
}

/** Alleen voor de test: reken zonder WebAssembly. */
let slow = false;
export const withoutWasm = (v: boolean) => { slow = v; };

function pointwise(x: Tensor, l: Conv, from: Bank): Tensor {
  const { w, b } = from(l);
  const size = x.n * x.n, X = x.data;
  const fast = slow ? undefined : pointwiseFast(X, w, b, l.in, l.out, size);
  if (fast) return { data: fast, c: l.out, n: x.n };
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

function spatial(x: Tensor, l: Conv, source: Bank): Tensor {
  const { w, b } = source(l);
  const { k, s } = l, pad = k >> 1, n = x.n, m = Math.floor((n + 2 * pad - k) / s) + 1;
  const X = x.data, fast = slow || s > 2 ? undefined : spatialFast(X, w, b, l.in, l.out, n, k, s, m, l.dw);
  if (fast) return { data: fast, c: l.out, n: m };
  const out = new Float32Array(l.out * m * m);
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

/** Een convolutie met de activatie erna. */
export function conv(x: Tensor, l: Conv, from: Bank): Tensor {
  const y = l.k === 1 ? pointwise(x, l, from) : spatial(x, l, from);
  activate(y.data, l.act);
  return y;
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

export interface Scores { types: number[]; colors: number[]; patterns: number[]; materials: number[]; embedding: number[] }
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

export interface Decoder { side: Conv[]; mix: Conv[][]; last: Conv }

/** Bouwt uit grove, slimme en fijne, domme tussenresultaten een scherp beeld op. */
function decode(taps: Tensor[], d: Decoder, from: Bank): Mask {
  let x = pointwise(taps[taps.length - 1], d.side[taps.length - 1], from);
  for (const l of d.mix[taps.length - 1] ?? []) x = conv(x, l, from);
  for (let k = taps.length - 2; k >= 0; k--) {
    x = double(x, pointwise(taps[k], d.side[k], from));
    for (const l of d.mix[k]) x = conv(x, l, from);
  }
  const last = pointwise(x, d.last, from);
  return { data: last.data, n: last.n };
}

/** Loopt de lagen van een MobileNet af. */
function walk(layers: Layer[], from: Bank, x: Tensor) {
  let saved: Tensor | undefined;
  let v: Float32Array = new Float32Array();
  let embedding: number[] = [];
  const taps: Tensor[] = [];
  for (const l of layers) {
    switch (l.op) {
      case "conv":
        x = conv(x, l, from);
        break;
      case "push":
        saved = l.res ? x : undefined;
        break;
      case "pop":
        if (l.res && saved) for (let i = 0; i < x.data.length; i++) x.data[i] += saved.data[i];
        break;
      case "se": {
        const g = dense(dense(means(x), l.a, from), l.b, from), size = x.n * x.n;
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
        v = dense(v, l, from);
    }
  }
  return { v, embedding, taps };
}

/** Een MobileNet dat alleen een masker maakt, of meer maskers achter elkaar (kinds.ts). */
export function runMask(net: { input: number; layers: Layer[]; decoder: Decoder }, from: Bank, input: Float32Array): Mask {
  return decode(walk(net.layers, from, { data: input, c: 3, n: net.input }).taps, net.decoder, from);
}

/** input: genormaliseerd RGB-beeld (3 x n x n). Geeft ruwe scores per onderdeel. */
export function run(input: Float32Array): Scores {
  const { v, embedding } = walk(spec.layers, main, { data: input, c: 3, n: spec.input });
  const all = Array.from(v);
  const take = (n: number) => all.splice(0, n);
  return {
    types: take(spec.types.length), colors: take(spec.colors.length),
    patterns: take(spec.patterns.length), materials: take(spec.materials.length), embedding,
  };
}
