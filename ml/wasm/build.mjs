// Zet kernel.wat om naar supabase/functions/_shared/cnn/kernel.ts. Nodig: npm i wabt
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const wabt = await createRequire(process.cwd() + "/")("wabt")();
const m = wabt.parseWat("kernel.wat", readFileSync(new URL("kernel.wat", import.meta.url), "utf8"), { simd: true });
m.validate();
const b64 = Buffer.from(m.toBinary({}).buffer).toString("base64");
writeFileSync(new URL("../../supabase/functions/_shared/cnn/kernel.ts", import.meta.url), `// Gegenereerd door ml/wasm/build.mjs uit kernel.wat. Niet met de hand aanpassen.
const CODE = "${b64}";

interface Core {
  memory: WebAssembly.Memory;
  pointwise(x: number, w: number, b: number, y: number, inn: number, out: number, size: number): void;
  spatial(x: number, w: number, y: number, wide: number, k: number, s: number, rows: number, cols: number): void;
  three(x: number, w: number, y: number, wide: number, rows: number, cols: number): void;
}
let core: Core | null | undefined;

/** Het geheugen van de kern, groot genoeg voor zoveel getallen; undefined als WebAssembly hier niet kan. */
function open(floats: number): { core: Core; f: Float32Array } | undefined {
  if (core === undefined) {
    try {
      const bytes = Uint8Array.from(atob(CODE), (c) => c.charCodeAt(0));
      core = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as unknown as Core;
    } catch {
      core = null;
    }
  }
  if (!core) return undefined;
  const need = floats * 4 + 64;
  if (core.memory.buffer.byteLength < need) core.memory.grow(Math.ceil((need - core.memory.buffer.byteLength) / 65536));
  return { core, f: new Float32Array(core.memory.buffer) };
}

/** 1x1-convolutie met SIMD, vier tot acht keer zo snel als gewone code. */
export function pointwiseFast(X: Float32Array, w: Float32Array, b: Float32Array, inn: number, out: number, size: number): Float32Array | undefined {
  // Alles op viervouden: de kern werkt met vier punten en vier kanalen tegelijk.
  const s = (size + 3) & ~3, c = (inn + 3) & ~3;
  const kern = open(c * s + out * c + ((out + 3) & ~3) + out * s);
  if (!kern) return undefined;
  const { core, f } = kern;
  const px = 4, pw = px + c * s, pb = pw + out * c, py = pb + ((out + 3) & ~3);
  if (s === size) f.set(X.subarray(0, inn * size), px);
  else for (let i = 0; i < inn; i++) { f.set(X.subarray(i * size, (i + 1) * size), px + i * s); f.fill(0, px + i * s + size, px + (i + 1) * s); }
  f.fill(0, px + inn * s, px + c * s);
  if (c === inn) f.set(w, pw);
  else for (let o = 0; o < out; o++) { f.set(w.subarray(o * inn, (o + 1) * inn), pw + o * c); f.fill(0, pw + o * c + inn, pw + (o + 1) * c); }
  f.set(b, pb);
  core.pointwise(px * 4, pw * 4, pb * 4, py * 4, c, out, s);
  if (s === size) return f.slice(py, py + out * size);
  const y = new Float32Array(out * size);
  for (let o = 0; o < out; o++) y.set(f.subarray(py + o * s, py + o * s + size), o * size);
  return y;
}

/** Convolutie van k bij k, per kanaal (dw) of over alle kanalen, met stap 1 of 2. */
export function spatialFast(
  X: Float32Array, w: Float32Array, b: Float32Array, inn: number, out: number, n: number, k: number, s: number, m: number, dw: boolean,
): Float32Array | undefined {
  const pad = k >> 1, wide = n + 2 * pad + 12, cols = (m + 3) & ~3, image = wide * (n + 2 * pad + 1);
  const px = 4, pw = px + image * (dw ? 1 : inn), py = pw + ((w.length + 3) & ~3);
  const kern = open(py + cols * m);
  if (!kern) return undefined;
  const { core, f } = kern, y = new Float32Array(out * m * m);
  const place = (c: number, at: number) => {
    f.fill(0, at, at + image);
    for (let r = 0; r < n; r++) f.set(X.subarray((c * n + r) * n, (c * n + r + 1) * n), at + (r + pad) * wide + pad);
  };
  if (!dw) for (let c = 0; c < inn; c++) place(c, px + c * image);
  f.set(w, pw);
  for (let o = 0; o < out; o++) {
    f.fill(b[o], py, py + cols * m);
    if (dw) place(o, px);
    for (let c = 0; c < (dw ? 1 : inn); c++) {
      const from = pw + (dw ? o : o * inn + c) * k * k, at = px + c * image;
      if (k === 3 && s === 1) core.three(at * 4, from * 4, py * 4, wide, m, cols);
      else core.spatial(at * 4, from * 4, py * 4, wide, k, s, m, cols);
    }
    for (let r = 0; r < m; r++) y.set(f.subarray(py + r * cols, py + r * cols + m), (o * m + r) * m);
  }
  return y;
}
`);
