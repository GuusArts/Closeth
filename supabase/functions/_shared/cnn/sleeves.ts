// Laat lange mouwen hangen. Op een foto liggen ze vaak wijd uit; aan een hanger vallen ze langs het lijf.
//
// Een mouw blijft over het hele armsgat aan het lijf vastzitten en buigt vanaf daar naar beneden: de bovenkant loopt
// over de schouder rond, de onderkant schuift bij de oksel in elkaar. Precies zo valt echte stof. Het lijf verandert niet.
import type { Picture } from "./straighten.ts";
import type { Point } from "./points.ts";

/** Een mouw in beeldpunten: schouderpunt, oksel, buiten- en binnenkant van de boord, en de hoek van de zoom. */
export interface Sleeve { s: Point; g: Point; co: Point; ci: Point; h: Point }

const HANG = 13, SPARE = 7; // graden vanaf recht naar beneden: zo hangt een mouw, en zoveel verder mag hij uitstaan
const FULL = 0.86; // zo breed blijft de mouw bovenaan; een beetje stof verdwijnt in de vouw onder de arm
const ROUND = 0.2; // over dit deel van de mouw loopt de schouder rond
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
const unit = (a: Point): Point => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l]; };

/** Hoeveel moet deze mouw draaien (radialen)? 0 = hij hangt al, of het is een korte mouw. */
function swing({ s, g, co, ci }: Sleeve) {
  const arm = sub(mix(co, ci, 0.5), mix(s, g, 0.5)), wide = Math.hypot(...sub(s, g)), long = Math.hypot(...arm);
  const side = Math.sign(arm[0]) || 1, angle = Math.atan2(Math.abs(arm[0]), arm[1]) * 180 / Math.PI;
  const turn = long > wide * 1.35 && angle > HANG + SPARE && angle < 125 ? (angle - HANG) * Math.PI / 180 * side : 0;
  return { wide, turn, side };
}

/** Ligt deze mouw zo wijd dat hij gaat hangen? */
export const spreadOut = (q: Sleeve) => swing(q).turn !== 0;

/** Waar liggen de boven- en onderkant van de mouw, voor en na het hangen? t: 0 bij het armsgat, 1 bij de boord. */
function bend(q: Sleeve, turn: number) {
  const top = sub(q.co, q.s), under = sub(q.ci, q.g), STEPS = 64;
  const spin = (v: Point, a: number): Point => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
  // De bovenkant houdt zijn lengte en buigt over de schouder heen naar beneden.
  const path: Point[] = [q.s];
  for (let i = 0; i < STEPS; i++) {
    const r = Math.min(1, (i + 0.5) / STEPS / ROUND), d = spin(top, turn * r * r * (3 - 2 * r)), last = path[i];
    path.push([last[0] + d[0] / STEPS, last[1] + d[1] / STEPS]);
  }
  const end = path[STEPS], tail = spin(top, turn), cuff = spin(sub(q.ci, q.co), turn), last: Point = [end[0] + cuff[0], end[1] + cuff[1]];
  const over = (t: number): Point => {
    if (t >= 1) return [end[0] + tail[0] * (t - 1), end[1] + tail[1] * (t - 1)];
    const i = Math.min(STEPS - 1, Math.floor(t * STEPS));
    return mix(path[i], path[i + 1], t * STEPS - i);
  };
  // De onderkant loopt op de gewone breedte van de mouw mee naar beneden. Bij de oksel schuift hij in elkaar: daar is hij het kortst.
  const dir = unit(tail), flip = Math.sign(dir[0] * cuff[1] - dir[1] * cuff[0]) || 1, inward: Point = [-dir[1] * flip, dir[0] * flip];
  const along = unit(top), hole = sub(q.g, q.s), wide = Math.abs(hole[0] * along[1] - hole[1] * along[0]) * FULL, slim = dot(cuff, inward);
  const line = (t: number): Point => { const o = over(t), v = wide + (slim - wide) * t, e = dot(cuff, dir) * t * t; return [o[0] + inward[0] * v + dir[0] * e, o[1] + inward[1] * v + dir[1] * e]; };
  let from = 0;
  while (from < 0.6 && dot(sub(line(from), q.g), dir) < 0) from += 1 / STEPS;
  const slow = Math.max(0.15, 2 - 1 / (1 - from)), ease = (v: number) => (v >= 1 ? 1 : v * v * (3 - 2 * v));
  const beneath = (t: number): Point => (t >= 1 ? [last[0] + tail[0] * (t - 1), last[1] + tail[1] * (t - 1)] : mix(q.g, line(from + (1 - from) * (slow * t + (1 - slow) * t * t)), ease(t / 0.4)));
  return {
    was: (t: number, u: number): Point => mix([q.s[0] + top[0] * t, q.s[1] + top[1] * t], [q.g[0] + under[0] * t, q.g[1] + under[1] * t], u),
    now: (t: number, u: number): Point => mix(over(t), beneath(t), u),
  };
}

/** undefined als er niets te doen is. */
export function dropSleeves(p: Picture, sleeves: Sleeve[]): Picture | undefined {
  const arms = sleeves.map((q) => ({ ...swing(q), q })).filter((m) => m.turn).map((m) => {
    const { q, side } = m, hole = unit(sub(q.g, q.s)), flip = Math.sign(hole[1] * side || 1), out: Point = [hole[1] * flip, -hole[0] * flip];
    // De deellijn vanuit de oksel: aan de ene kant de mouw, aan de andere het lijf.
    const a = unit(sub(q.ci, q.g)), b = unit(sub(q.h, q.g)), half = unit([a[0] + b[0], a[1] + b[1]]), across = Math.sign(a[0] * half[1] - a[1] * half[0]);
    /** Zoveel beeldpunten voorbij het armsgat; bij het lijf hoort -Infinity. */
    const past = (x: number, y: number) => {
      const r: Point = [x - q.g[0], y - q.g[1]];
      const body = dot(r, half) > 0 && (r[0] * half[1] - r[1] * half[0]) * across < 0;
      return body ? -Infinity : (x - q.s[0]) * out[0] + (y - q.s[1]) * out[1];
    };
    return { ...m, ...bend(q, m.turn), past };
  });
  if (!arms.length) return undefined;
  const { width: w, height: h, raw } = p, line = 1 + w * 4;

  // Het net over elke mouw: t langs de mouw, u van boven naar onder, met een rand eromheen omdat een mouw niet recht is.
  const T = 56, U = 28, quads: { a: Point[]; b: Point[]; t: number; past: (x: number, y: number) => number }[] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { was, now, past } of arms) for (let i = 0; i < T; i++) for (let j = 0; j < U; j++) {
    const spots = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([i, j]) => [i / T * 1.25, j / U * 1.9 - 0.45]);
    quads.push({ a: spots.map(([t, u]) => was(t, u)), b: spots.map(([t, u]) => now(t, u)), t: (i + 0.5) / T * 1.25, past });
  }
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && raw[(y | 0) * line + 4 + (x | 0) * 4] > 60;
  const reach = ([x, y]: Point) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  for (const { a, b, past } of quads) if (a.some(([x, y]) => solid(x, y) && past(x, y) > 0)) b.forEach(reach);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (solid(x, y) && !arms.some((m) => m.past(x, y) > 1)) reach([x, y]);

  const PAD = 4, ox = Math.floor(x0) - PAD, oy = Math.floor(y0) - PAD, W = Math.ceil(x1) + PAD - ox, H = Math.ceil(y1) + PAD - oy, row = 1 + W * 4;
  const out = new Uint8Array(H * row), sleeve = new Float32Array(W * H);
  // Het lijf blijft liggen, tot aan het armsgat.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = y * line + 1 + x * 4, X = x - ox, Y = y - oy;
    if (!raw[s + 3] || X < 0 || Y < 0 || X >= W || Y >= H || arms.some((m) => m.past(x, y) > 1.5)) continue;
    const d = Y * row + 1 + X * 4;
    out[d] = raw[s]; out[d + 1] = raw[s + 1]; out[d + 2] = raw[s + 2]; out[d + 3] = raw[s + 3];
  }
  for (const { a: A, b: B, t, past } of quads) {
    if (!A.some(([x, y]) => x > -9 && y > -9 && x < w + 9 && y < h + 9)) continue;
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) {
      const ax = B[i][0] - ox, ay = B[i][1] - oy, bx = B[j][0] - ox, by = B[j][1] - oy, cx = B[k][0] - ox, cy = B[k][1] - oy;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), before = (A[j][0] - A[i][0]) * (A[k][1] - A[i][1]) - (A[j][1] - A[i][1]) * (A[k][0] - A[i][0]);
      if (Math.abs(area) < 0.02 || area * before < 0) continue; // omgeklapt: zit in de vouw van de oksel
      const ty = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), end = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
      const tx = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), stop = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
      for (let y = ty; y <= end; y++) for (let x = tx; x <= stop; x++) {
        const qx = x + 0.5 - ax, qy = y + 0.5 - ay, wb = (qx * (cy - ay) - qy * (cx - ax)) / area, wc = ((bx - ax) * qy - (by - ay) * qx) / area, wa = 1 - wb - wc;
        if (wa < 0 || wb < 0 || wc < 0) continue;
        const sx = A[i][0] * wa + A[j][0] * wb + A[k][0] * wc - 0.5, sy = A[i][1] * wa + A[j][1] * wb + A[k][1] * wc - 0.5;
        if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) continue;
        const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, s0 = iy * line + 1 + ix * 4, s1 = s0 + line;
        // Kleuren tellen mee naar hun dekking, anders sluipt er zwart in de rand.
        const w0 = (1 - fx) * (1 - fy) * raw[s0 + 3], w1 = fx * (1 - fy) * raw[s0 + 7], w2 = (1 - fx) * fy * raw[s1 + 3], w3 = fx * fy * raw[s1 + 7], all = w0 + w1 + w2 + w3;
        const f = all / 255 * Math.max(0, Math.min(1, past(sx, sy) + 0.5));
        if (f < 0.01) continue;
        const d = y * row + 1 + x * 4, under = out[d + 3] / 255, sum = f + under * (1 - f);
        for (let n = 0; n < 3; n++) {
          const col = (raw[s0 + n] * w0 + raw[s0 + 4 + n] * w1 + raw[s1 + n] * w2 + raw[s1 + 4 + n] * w3) / all;
          out[d + n] = (col * f + out[d + n] * under * (1 - f)) / sum + 0.5;
        }
        out[d + 3] = Math.min(255, sum * 255 + 0.5);
        sleeve[y * W + x] = Math.max(sleeve[y * W + x], f * Math.min(1, 0.35 + t * 2.5));
      }
    }
  }
  shade(out, W, H, sleeve, Math.max(4, Math.round(Math.max(w, h) / 90)));
  return { raw: out, width: W, height: H };
}

/** Een smalle, zachte schaduw op het lijf langs de mouw, zodat je ze uit elkaar houdt. */
function shade(out: Uint8Array, W: number, H: number, sleeve: Float32Array, r: number) {
  let a = sleeve;
  for (let round = 0; round < 2; round++) for (const step of [1, W]) {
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
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, dark = a[i] * (sleeve[i] > 0.2 ? 0 : 1 - sleeve[i]);
    if (dark < 0.01) continue;
    const d = y * (1 + W * 4) + 1 + x * 4, f = 1 - 0.42 * dark;
    out[d] *= f; out[d + 1] *= f; out[d + 2] *= f;
  }
}
