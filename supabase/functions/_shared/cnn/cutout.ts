// Knipt het kledingstuk uit de foto: PNG met doorzichtige achtergrond, strak bijgesneden.
import type { Pixels } from "./image.ts";
import type { Mask } from "./net.ts";

const MAX_SIDE = 640;

export interface CutoutResult { png: Uint8Array; ratio: number }

/** Nummert aaneengesloten vlakken; sizes[id] is het aantal punten. */
function regions(on: Uint8Array, n: number): { label: Int32Array; sizes: number[] } {
  const label = new Int32Array(n * n), sizes = [0];
  const stack: number[] = [];
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || label[s]) continue;
    const id = sizes.push(0) - 1;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!, x = p % n;
      sizes[id]++;
      for (const q of [x > 0 ? p - 1 : -1, x < n - 1 ? p + 1 : -1, p - n, p + n]) {
        if (q >= 0 && q < on.length && on[q] && !label[q]) {
          label[q] = id;
          stack.push(q);
        }
      }
    }
  }
  return { label, sizes };
}

/** Houdt alleen het grootste aaneengesloten stuk (plus losse delen van minstens een kwart daarvan, zoals een tweede schoen). */
function mainParts(on: Uint8Array, n: number): Uint8Array {
  const { label, sizes } = regions(on, n);
  const biggest = Math.max(...sizes);
  const out = on.map((_, i) => (label[i] && sizes[label[i]] >= biggest / 4 ? 1 : 0));
  // Kleine gaten midden in het stuk zijn vlekken in het masker, geen achtergrond.
  const holes = regions(out.map((v) => 1 - v), n);
  return out.map((v, i) => (v || holes.sizes[holes.label[i]] < biggest * 0.02 ? 1 : 0));
}

/** undefined als het masker niet te vertrouwen is; de app toont dan gewoon de foto. */
export async function cutout(photo: Pixels, mask: Mask): Promise<CutoutResult | undefined> {
  const n = mask.n, scale = n / Math.max(photo.width, photo.height);
  const w = photo.width * scale, h = photo.height * scale, left = (n - w) / 2, top = (n - h) / 2;
  const keep = mainParts(Uint8Array.from(mask.data, (v) => (v > 0 ? 1 : 0)), n);
  let x0 = n, x1 = -1, y0 = n, y1 = -1, area = 0, sure = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!keep[y * n + x]) continue;
      area++;
      if (mask.data[y * n + x] > 1.5) sure++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  const share = area / (w * h);
  if (share < 0.03 || share > 0.93 || sure / area < 0.6) return undefined;

  // Uitsnede in fotopixels, met een klein randje.
  const px = (v: number) => (v - left) / scale, py = (v: number) => (v - top) / scale;
  const cx0 = Math.max(0, Math.floor(px(x0 - 1))), cx1 = Math.min(photo.width, Math.ceil(px(x1 + 2)));
  const cy0 = Math.max(0, Math.floor(py(y0 - 1))), cy1 = Math.min(photo.height, Math.ceil(py(y1 + 2)));
  const shrink = Math.min(1, MAX_SIDE / Math.max(cx1 - cx0, cy1 - cy0));
  const ow = Math.max(1, Math.round((cx1 - cx0) * shrink)), oh = Math.max(1, Math.round((cy1 - cy0) * shrink));

  const raw = new Uint8Array(oh * (1 + ow * 4));
  const at = (x: number, y: number) => {
    const i = Math.min(n - 1, Math.max(0, y)) * n + Math.min(n - 1, Math.max(0, x));
    return keep[i] ? Math.max(mask.data[i], mask.data[i] > 0 ? 0 : 1.5) : Math.min(mask.data[i], -1);
  };
  for (let y = 0; y < oh; y++) {
    const sy = cy0 + (y + 0.5) / shrink, my = sy * scale + top - 0.5, iy = Math.floor(my), fy = my - iy;
    let o = y * (1 + ow * 4) + 1;
    for (let x = 0; x < ow; x++) {
      const sx = cx0 + (x + 0.5) / shrink, mx = sx * scale + left - 0.5, ix = Math.floor(mx), fx = mx - ix;
      const v = (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
      const a = Math.max(0, Math.min(1, 0.5 + (v - 0.35) * 0.9)); // iets naar binnen: liever een randje eraf dan achtergrond erbij
      const i = (Math.min(photo.height - 1, sy | 0) * photo.width + Math.min(photo.width - 1, sx | 0)) * 3;
      raw[o++] = photo.data[i]; raw[o++] = photo.data[i + 1]; raw[o++] = photo.data[i + 2];
      raw[o++] = Math.round(a * 255);
      if (a === 0) raw[o - 4] = raw[o - 3] = raw[o - 2] = 0;
    }
  }
  return { png: await png(raw, ow, oh), ratio: Math.round(ow / oh * 1000) / 1000 };
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

async function png(raw: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const packed = new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const chunk = (type: string, body: Uint8Array) => {
    const out = new Uint8Array(body.length + 12), view = new DataView(out.buffer);
    view.setUint32(0, body.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(body, 8);
    let c = 0xffffffff;
    for (let i = 4; i < out.length - 4; i++) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8);
    view.setUint32(out.length - 4, (c ^ 0xffffffff) >>> 0);
    return out;
  };
  const head = new Uint8Array(13), view = new DataView(head.buffer);
  view.setUint32(0, width); view.setUint32(4, height);
  head[8] = 8; head[9] = 6; // 8 bits, RGBA
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", packed), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
