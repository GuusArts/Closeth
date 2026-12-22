// Gegenereerd door ml/wasm/build.mjs uit kernel.wat. Niet met de hand aanpassen.
const CODE = "AGFzbQEAAAABCwFgB39/f39/f38AAwIBAAUDAQAQBxYCBm1lbW9yeQIACXBvaW50d2lzZQAACvUCAfICAg1/BHsgBkECdCETAkADQCAHIAZPDQEgBiAHayEIIAhBgAhLBEBBgAghCAsgCEECdCENQQAhCQJAA0AgCSAFTw0BIAMgCSATbCAHQQJ0amohDiACIAlBAnRq/QkCACEUQQAhCwNAIA4gC2ogFP0LBAAgC0EQaiILIA1JDQALIAEgCSAEbEECdGohDCAAIAdBAnRqIQ9BACEKAkADQCAKIARPDQEgDP0JAgAhFCAM/QkCBCEVIAz9CQIIIRYgDP0JAgwhFyAPIBNqIRAgECATaiERIBEgE2ohEkEAIQsDQCAOIAtqIA4gC2r9AAQAIBQgDyALav0ABAD95gEgFSAQIAtq/QAEAP3mAf3kASAWIBEgC2r9AAQA/eYBIBcgEiALav0ABAD95gH95AH95AH95AH9CwQAIAtBEGoiCyANSQ0ACyASIBNqIQ8gDEEQaiEMIApBBGohCgwACwsgCUEBaiEJDAALCyAHIAhqIQcMAAsLCw==";

type Pointwise = (x: number, w: number, b: number, y: number, inn: number, out: number, size: number) => void;
let core: { memory: WebAssembly.Memory; pointwise: Pointwise } | null | undefined;

/** 1x1-convolutie met SIMD, vier tot acht keer zo snel als gewone code. Geeft undefined als dat hier niet kan. */
export function pointwiseFast(X: Float32Array, w: Float32Array, b: Float32Array, inn: number, out: number, size: number): Float32Array | undefined {
  if (core === undefined) {
    try {
      const bytes = Uint8Array.from(atob(CODE), (c) => c.charCodeAt(0));
      core = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as unknown as NonNullable<typeof core>;
    } catch {
      core = null;
    }
  }
  if (!core) return undefined;
  // Alles op viervouden: de kern werkt met vier punten en vier kanalen tegelijk.
  const s = (size + 3) & ~3, c = (inn + 3) & ~3;
  const need = (c * s + out * c + ((out + 3) & ~3) + out * s) * 4 + 64;
  if (core.memory.buffer.byteLength < need) core.memory.grow(Math.ceil((need - core.memory.buffer.byteLength) / 65536));
  const f = new Float32Array(core.memory.buffer);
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
