// Knipt het kledingstuk uit de foto: PNG met doorzichtige achtergrond, strak bijgesneden.
import type { Pixels } from "./image.ts";
import { iron, type Press } from "./iron.ts";
import { light } from "./light.ts";
import type { Mask } from "./net.ts";
import { straighten } from "./straighten.ts";

const MAX_SIDE = 960;

export interface CutoutResult {
  png: Uint8Array; ratio: number;
  /** Hetzelfde stuk met de mouwen wijd, voor 3D. Alleen als dat iets anders is. */
  spread?: Uint8Array;
  /** 0-1: hoe netjes is deze uitsnede? Om uit meerdere foto's de beste te kiezen. */
  quality: number;
}

/**
 * Een nette uitsnede heeft weinig twijfel, een gladde rand, ligt vrij van de fotorand,
 * is groot genoeg in beeld en scherp.
 */
function judge(photo: Pixels, mask: Mask, keep: Uint8Array, area: number, share: number, box: { l: number; r: number; t: number; b: number }): number {
  const n = mask.n;
  let doubt = 0, edge = 0, cut = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x, on = keep[i];
      if (Math.abs(mask.data[i]) < 1.5) doubt++;
      if (x < n - 1 && on !== keep[i + 1]) edge++;
      if (y < n - 1 && on !== keep[i + n]) edge++;
      if (on && (x <= box.l + 1 || x >= box.r - 2 || y <= box.t + 1 || y >= box.b - 2)) cut++;
    }
  }
  const side = Math.sqrt(area);
  // Scherpte: hoe hard verschillen buurpixels in het kledingstuk?
  const scale = Math.max(photo.width, photo.height) / n;
  let diff = 0, count = 0;
  for (let i = 0; i < n * n; i += 3) {
    if (!keep[i] || mask.data[i] < 2) continue;
    const px = Math.floor((i % n + 0.5 - box.l) * scale), py = Math.floor((Math.floor(i / n) + 0.5 - box.t) * scale);
    if (px < 1 || py < 1 || px >= photo.width - 1 || py >= photo.height - 1) continue;
    const g = (x: number, y: number) => photo.data[(y * photo.width + x) * 3 + 1];
    diff += Math.abs(4 * g(px, py) - g(px - 1, py) - g(px + 1, py) - g(px, py - 1) - g(px, py + 1));
    count++;
  }
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const calm = clamp(1.25 - doubt / side / 2.2), even = clamp(1.7 - edge / side / 10), free = clamp(1 - cut / side / 1.2);
  const big = clamp(share / 0.12), sharp = clamp(diff / Math.max(1, count) / 6);
  return Math.round((calm * 0.35 + even * 0.3 + free * 0.2 + big * 0.05 + sharp * 0.1) * 1000) / 1000;
}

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

/** Maakt de omtrek vloeiend: hapjes van een paar punten verdwijnen, de vorm blijft. */
function even(line: Float32Array, n: number): Float32Array {
  const K = [0.05, 0.12, 0.2, 0.26, 0.2, 0.12, 0.05];
  let a = line.map((v) => Math.max(-3, Math.min(3, v * 1.5)));
  for (const step of [1, n]) {
    const b = new Float32Array(n * n);
    for (let i = 0; i < b.length; i++) {
      const at = step === 1 ? i % n : (i / n) | 0;
      let s = 0;
      for (let k = -3; k <= 3; k++) s += K[k + 3] * a[i + (Math.min(n - 1, Math.max(0, at + k)) - at) * step];
      b[i] = s;
    }
    a = b;
  }
  return a;
}

/**
 * Aan de rand zit in elke pixel nog wat achtergrond gemengd: dat geeft een licht of donker lijntje.
 * Die pixels krijgen daarom de kleur van de stof ernaast.
 */
function cleanRim(raw: Uint8Array, w: number, h: number) {
  const line = 1 + w * 4, done = new Uint8Array(w * h);
  const at = (x: number, y: number) => y * line + 1 + x * 4;
  const solid = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || raw[at(x, y) + 3] > 250;
  let rim: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (raw[at(x, y) + 3] === 0) continue;
      // De rand is nog twee pixels verder naar binnen vervuild.
      if (solid(x, y) && solid(x + 2, y) && solid(x - 2, y) && solid(x, y + 2) && solid(x, y - 2)) done[y * w + x] = 1;
      else rim.push(y * w + x);
    }
  }
  for (let round = 0; round < 12 && rim.length; round++) {
    const left: number[] = [], ready: number[] = [];
    for (const i of rim) {
      const x = i % w, y = (i - x) / w;
      let r = 0, g = 0, b = 0, c = 0;
      for (let q = Math.max(0, y - 1); q <= Math.min(h - 1, y + 1); q++) {
        for (let p = Math.max(0, x - 1); p <= Math.min(w - 1, x + 1); p++) {
          if (!done[q * w + p]) continue;
          const o = at(p, q);
          r += raw[o]; g += raw[o + 1]; b += raw[o + 2]; c++;
        }
      }
      if (c === 0) { left.push(i); continue; }
      const o = at(x, y);
      raw[o] = r / c; raw[o + 1] = g / c; raw[o + 2] = b / c;
      ready.push(i);
    }
    for (const i of ready) done[i] = 1;
    rim = left;
  }
}

/**
 * cloth: het is kleding (geen schoen of tas), dus strijken; "bottom" is een broek of rok. hang: ook recht hangen.
 * undefined als het masker niet te vertrouwen is; de app toont dan gewoon de foto.
 */
export async function cutout(photo: Pixels, mask: Mask, cloth?: "top" | "bottom", hang = false, press?: Press, note?: (s: string) => void): Promise<CutoutResult | undefined> {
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
  const line = mask.data.map((v, i) => (keep[i] ? Math.max(v, v > 0 ? 0 : 1.5) : Math.min(v, -1)));
  // Stof heeft een vloeiende rand; hapjes en trapjes van het masker strijken we ook glad.
  const rim = cloth ? even(line, n) : line;
  const at = (x: number, y: number) => rim[Math.min(n - 1, Math.max(0, y)) * n + Math.min(n - 1, Math.max(0, x))];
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
  cleanRim(raw, ow, oh);
  if (cloth) iron(raw, ow, oh, 1, press, note);
  const flat = { raw, width: ow, height: oh }, { hung: neat, spread } = (cloth && hang && straighten(flat, cloth === "bottom", note)) || { hung: flat };
  if (cloth) light(neat, press?.body ?? 0.35);
  return {
    png: await png(neat.raw, neat.width, neat.height),
    // In 3D valt er al licht op de stof, dus dat hoeft er hier niet bij.
    ...(spread && { spread: await png(spread.raw, spread.width, spread.height) }),
    ratio: Math.round(neat.width / neat.height * 1000) / 1000,
    quality: judge(photo, mask, keep, area, share, { l: left, r: left + w, t: top, b: top + h }),
  };
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

/**
 * Bewaart per rij het verschil met de rij erboven (PNG-filter 2) en rondt kleuren af op vieren. Dat zie je
 * niet, maar de uitsnede wordt ruim twee keer zo klein, en je hele rek staat dus sneller op je scherm.
 */
function byRow(raw: Uint8Array, width: number): Uint8Array {
  const line = 1 + width * 4, out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) if ((i % line) % 4) raw[i] = raw[i] > 253 ? 255 : (raw[i] + 2) & 252;
  for (let a = 0; a < raw.length; a += line) {
    out[a] = 2;
    for (let i = a + 1; i < a + line; i++) out[i] = raw[i] - (a ? raw[i - line] : 0);
  }
  return out;
}

export async function png(pixels: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const raw = byRow(pixels, width);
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
