// Een capuchon: alles boven de halslijn wordt een eigen ronde vorm die op de hals komt te staan.
import { bleed, flank } from "./fabric.js";
import { puff } from "./puff.js";

/** Welk deel van de foto is capuchon? named: de app weet al dat het er een heeft. */
export function hoodArea(im, L, named) {
  const { width: w, height: h, data: d } = im,
    [ax, ay] = L.nL,
    [bx, by] = L.nR,
    nw = Math.hypot(bx - ax, by - ay),
    line = (x) => ay + ((by - ay) * (x - ax)) / (bx - ax || 1);
  let x0 = w,
    x1 = 0,
    y0 = h,
    n = 0;
  for (let y = 0; y < Math.min(h, Math.max(ay, by)); y++)
    for (let x = Math.max(0, Math.round(ax - nw)); x < Math.min(w, bx + nw); x++)
      if (y < line(x) && d[(y * w + x) * 4 + 3] > 128) {
        n++;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
      }
  const tall = (ay + by) / 2 - y0;
  if (!(named ? tall > nw * 0.35 && n > nw * nw * 0.25 : tall > nw * 0.95 && n > nw * nw * 0.75)) return null;
  return { x0, x1, y0, line, nw, mid: [(ax + bx) / 2, (ay + by) / 2] };
}
/** De foto zonder capuchon, om eerlijk te meten hoe goed het patroon past. */
export function without(im, a) {
  const data = Uint8ClampedArray.from(im.data);
  for (let y = 0; y < im.height; y++) for (let x = a.x0; x <= a.x1; x++) if (y < a.line(x)) data[(y * im.width + x) * 4 + 3] = 0;
  return { width: im.width, height: im.height, data };
}
/** im: de uitgeknipte foto, back: effen stof van hetzelfde stuk, px: centimeters per beeldpunt. */
export function hood(im, a, back, px) {
  const p = 3,
    X = Math.max(0, a.x0 - p),
    Y = Math.max(0, a.y0 - p),
    w = Math.min(im.width, a.x1 + p) - X,
    low = Math.round(a.nw * 0.14),
    h = Math.min(im.height, Math.round(Math.max(a.line(a.x0), a.line(a.x1), a.mid[1]))) + low - Y,
    cut = (s) => {
      const o = new ImageData(w, h);
      for (let y = 0; y < h; y++) o.data.set(s.data.subarray(((y + Y) * s.width + X) * 4, ((y + Y) * s.width + X + w) * 4), y * w * 4);
      return o;
    },
    c = cut(im);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const under = y + Y - a.line(x + X);
      if (under > low || (under > 0 && Math.abs(x + X - a.mid[0]) > a.nw * 0.5)) c.data[(y * w + x) * 4 + 3] = 0;
    }
  const q = puff(c, { cm: Math.max(w, h) * px, round: 0.8, cells: 64 }),
    front = bleed(c),
    rear = cut(back);
  flank(
    rear,
    front,
    q.sides.map((s) => [...s].sort((e, f) => f[1] - e[1])),
    0.16,
  );
  return { puff: q, maps: { front, back: rear }, foot: [(a.mid[0] - X - w / 2) * px, (h / 2 - (a.mid[1] - Y)) * px] };
}
