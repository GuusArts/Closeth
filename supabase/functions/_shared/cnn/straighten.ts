// Hangt een scheef of slordig gefotografeerd kledingstuk recht.
//
// 1. Het puntennetwerk zoekt hals, schouders, boorden, zoom, taille en pijpen; daarmee krijgt elk punt
//    van de omtrek een vaste betekenis ("halverwege de linkermouw").
// 2. Links en rechts worden gemiddeld: zo ontstaat een rechte, gelijke omtrek.
// 3. De vormenbibliotheek (ml/shapes.py) trekt die een beetje naar nette stukken met dezelfde vorm.
// 4. De eigen stof wordt zacht in die omtrek getrokken; de print blijft zo rustig mogelijk.
// Rekt de stof te veel, of lijkt de vorm nergens op, dan blijft de uitsnede zoals hij was.
import { bytes } from "./bytes.ts";
import { findPoints, type Found, type Point } from "./points.ts";
import { SEGMENTS, SHAPES, SHAPES_INT8 } from "./shapes.ts";
import { dropSleeves, type Sleeve, spreadOut } from "./sleeves.ts";

type Kind = keyof typeof SEGMENTS;
type Line = Point[];
export interface Picture { raw: Uint8Array; width: number; height: number }
/** hung: zoals het aan de hanger hoort. spread: met de mouwen nog wijd, want zo past het in 3D om het lijf. */
export interface Hung { hung: Picture; spread?: Picture }

/** Grenzen, gekozen op foto's die het netwerk niet kende (zie ml/README.md). */
const LIMIT = { doubt: 0.09, far: 0.09, stretch: 0.32, turn: 9.5, strange: 0.26, uneven: 0.45, open: 0.05 };
const PULL = 0.3, NEAR = 5, SOFT = 0.012, PAD = 3;

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const middle = (l: Line): Point => {
  let x = 0, y = 0;
  for (const p of l) { x += p[0]; y += p[1]; }
  return [x / l.length, y / l.length];
};
const extent = (l: Line) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of l) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
};
/** Gemiddelde afstand tot het midden: de maat van een vorm. */
const spread = (l: Line, c: Point) => Math.sqrt(l.reduce((s, p) => s + (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2, 0) / l.length);

/** Per soort: waar elk stukje omtrek begint, en welk punt het spiegelbeeld is van welk punt. */
const plan = Object.fromEntries((Object.keys(SEGMENTS) as Kind[]).map((k) => {
  const start: Record<string, [from: number, count: number]> = {};
  let n = 0;
  for (const [a, b, count] of SEGMENTS[k]) { start[`${a} ${b}`] = [n, count]; n += count; }
  const swap = (s: string) => s === "gM" ? s : s.slice(0, -1) + (s.endsWith("L") ? "R" : "L");
  const mirror = new Array<number>(n);
  for (const [a, b, count] of SEGMENTS[k]) {
    const [s] = start[`${a} ${b}`], [q, c] = start[`${swap(b)} ${swap(a)}`];
    for (let i = 0; i < count; i++) mirror[s + i] = (q + c - i) % n;
  }
  return [k, { start, mirror, n }];
})) as Record<Kind, { start: Record<string, [number, number]>; mirror: number[]; n: number }>;

/** De buitenrand van het grootste vlak, van de hals naar links en zo rond. open: welk deel daarbinnen een gat is. */
function trace(p: Picture): { edge: Line; open: number } {
  const step = Math.max(1, Math.max(p.width, p.height) / 420), w = Math.floor(p.width / step) + 2, h = Math.floor(p.height / step) + 2;
  const on = new Uint8Array(w * h), line = 1 + p.width * 4;
  for (let y = 0; y < h - 2; y++) {
    for (let x = 0; x < w - 2; x++) on[(y + 1) * w + x + 1] = p.raw[Math.floor((y + 0.5) * step) * line + 4 + Math.floor((x + 0.5) * step) * 4] > 127 ? 1 : 0;
  }
  let best = 0, first = -1;
  const seen = new Uint8Array(w * h), stack: number[] = [];
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || seen[s]) continue;
    let size = 0;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (on[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
    if (size > best) { best = size; first = s; }
  }
  if (first < 0) return { edge: [], open: 0 };
  // Met de hand langs de rand (Moore), vanaf het bovenste punt.
  const around = [-1, -w - 1, -w, -w + 1, 1, w + 1, w, w - 1], out: Line = [];
  let at = first, back = 0;
  for (let guard = 0; guard < on.length; guard++) {
    out.push([(at % w - 0.5) * step, (Math.floor(at / w) - 0.5) * step]);
    let k = 1;
    while (k <= 8 && !on[at + around[(back + k) % 8]]) k++;
    if (k > 8) break;
    const go = (back + k) % 8;
    at += around[go];
    back = (go + 4) % 8;
    if (at === first && out.length > 2) break;
  }
  let area = 0;
  for (let i = 0; i < out.length; i++) { const a = out[i], b = out[(i + 1) % out.length]; area += a[0] * b[1] - a[1] * b[0]; }
  // De rand loopt door het midden van de pixels, dus een halve pixel rondom telt nog mee.
  const full = Math.abs(area) / 2 / step ** 2 + out.length / 2 + 1;
  return { edge: area > 0 ? out.reverse() : out, open: 1 - best / full };
}

/** n punten op gelijke afstand langs de omtrek, van i tot (niet tot en met) j. */
function sample(edge: Line, i: number, j: number, n: number): Line {
  const N = edge.length, steps = (j - i + N) % N, far = [0];
  for (let k = 1; k <= steps; k++) far.push(far[k - 1] + dist(edge[(i + k - 1) % N], edge[(i + k) % N]));
  const out: Line = [];
  for (let q = 0, k = 0; q < n; q++) {
    const t = far[steps] * q / n;
    while (k < steps - 1 && far[k + 1] < t) k++;
    const a = edge[(i + k) % N], b = edge[(i + k + 1) % N], f = (t - far[k]) / Math.max(1e-9, far[k + 1] - far[k]);
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

/** De omtrek in vaste volgorde. glued: de mouwen liggen helemaal tegen het lijf. */
function read(edge: Line, found: Found, long: number, bottom: boolean, glued = false): { kind: Kind; line: Line } | undefined {
  const f = bottom ? (found.chance[2] > found.chance[1] ? "s" : "b") : "t";
  if (glued && f !== "t") return undefined;
  const kind: Kind = f === "t" && (found.sleeves < 0 || glued) ? "v" : f;
  const names = SEGMENTS[kind].map(([a]) => a as string), fixed = names.filter((n) => n[0] !== "g"), N = edge.length;
  const key = (n: string) => `${f}.${glued && n[0] === "a" ? "co" + n[1] : n}`;
  const worst = fixed.map((n) => found.doubt[key(n)]).sort((a, b) => b - a);
  if ((worst[0] + worst[1] + worst[2]) / 3 > LIMIT.doubt) return undefined;
  const at: Record<string, number> = {};
  for (const n of fixed) {
    const p = found.at[key(n)];
    let low = Infinity;
    for (let i = 0; i < N; i++) { const d = dist(edge[i], p); if (d < low) { low = d; at[n] = i; } }
    if (low > LIMIT.far * long) return undefined;
  }
  // De kier tussen mouw en lijf (of tussen de pijpen) is het diepste punt van de omtrek tussen boord en zoom.
  for (const [g, u, v] of [["gL", "ciL", "hL"], ["gR", "hR", "ciR"], ["gM", "hiL", "hiR"]]) {
    if (!names.includes(g)) continue;
    const steps = (at[v] - at[u] + N) % N;
    if (steps < 3 || steps > N * 0.75) return undefined;
    const a = edge[at[u]], b = edge[at[v]], ex = b[0] - a[0], ey = b[1] - a[1];
    let deep = -1, here = 1;
    for (let i = 1; i < steps; i++) {
      const p = edge[(at[u] + i) % N], d = Math.abs(ex * (p[1] - a[1]) - ey * (p[0] - a[0])) * (1 - 0.15 * Math.abs(i / steps - 0.5));
      if (d > deep) { deep = d; here = i; }
    }
    at[g] = (at[u] + here) % N;
  }
  const first = at[names[0]], order = names.map((n) => (at[n] - first + N) % N);
  for (let q = 1; q < order.length; q++) {
    if (order[q] <= order[q - 1] && order[q - 1] - order[q] < 0.04 * N) order[q] = order[q - 1] + 1; // twee punten vallen bijna samen
    if (order[q] <= order[q - 1] || order[q] >= N) return undefined;
  }
  const line = SEGMENTS[kind].flatMap(([, , n], i) => sample(edge, (order[i] + first) % N, ((order[i + 1] ?? N) + first) % N, n));
  return { kind, line };
}

/** Draait, schaalt en schuift a zo dat hij het best op b past. */
function fit(a: Line, b: Line, weight?: number[]) {
  let W = 0, ax = 0, ay = 0, bx = 0, by = 0;
  a.forEach((p, i) => { const w = weight?.[i] ?? 1; W += w; ax += p[0] * w; ay += p[1] * w; bx += b[i][0] * w; by += b[i][1] * w; });
  ax /= W; ay /= W; bx /= W; by /= W;
  let re = 0, im = 0, all = 0;
  a.forEach((p, i) => {
    const w = weight?.[i] ?? 1, x = p[0] - ax, y = p[1] - ay, u = b[i][0] - bx, v = b[i][1] - by;
    re += w * (x * u + y * v); im += w * (x * v - y * u); all += w * (x * x + y * y);
  });
  re /= all; im /= all;
  return { size: Math.hypot(re, im), move: ([x, y]: Point): Point => [bx + (x - ax) * re - (y - ay) * im, by + (x - ax) * im + (y - ay) * re] };
}

/** De rechte, gelijke omtrek. source is de eigen omtrek, met een sneetje erbij waar maar een mouw aan het lijf vastzit. */
function even(kind: Kind, own: Line) {
  const { start, mirror, n } = plan[kind], source = own.slice();
  const flipped = (weight?: number[]) => {
    const m = mirror.map((i): Point => [-source[i][0], source[i][1]]);
    return m.map(fit(m, source, weight).move);
  };
  if (kind === "t") {
    const weight = new Array<number>(n).fill(1);
    for (const s of ["ciL gL", "gL hL", "hR gR", "gR ciR"]) { const [i, c] = start[s]; weight.fill(0.02, i, i + c); }
    const m = flipped(weight), e = extent(source), long = Math.max(e.x1 - e.x0, e.y1 - e.y0);
    const gaps = [["ciL gL", "gL hL"], ["hR gR", "gR ciR"]].map(([p, q]) => {
      const [i, c] = start[p], [j, d] = start[q], a = source[i], g = source[j], b = source[(j + d) % n];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      return { from: i, count: c + d, deep: Math.abs(ex * (g[1] - a[1]) - ey * (g[0] - a[0])) / Math.max(1, Math.hypot(ex, ey)) / long };
    }).sort((a, b) => a.deep - b.deep);
    if (gaps[1].deep - gaps[0].deep > 0.05) {
      const { from, count } = gaps[0], end = (from + count) % n, a = source[from], b = source[end];
      const p = [a[0] - m[from][0], a[1] - m[from][1]], q = [b[0] - m[end][0], b[1] - m[end][1]];
      for (let i = 0; i < count; i++) {
        const t = i / count, o = m[from + i];
        source[from + i] = [o[0] + p[0] * (1 - t) + q[0] * t, o[1] + p[1] * (1 - t) + q[1] * t];
      }
    }
  }
  const both = flipped().map((p, i): Point => [(p[0] + source[i][0]) / 2, (p[1] + source[i][1]) / 2]);
  // Welke kant is rechts? Alle lijntjes van een punt naar zijn spiegelbeeld wijzen dezelfde kant op.
  let far: Point = [0, 0];
  const across = both.map((p, i): Point => [both[mirror[i]][0] - p[0], both[mirror[i]][1] - p[1]]);
  for (const d of across) if (Math.hypot(...d) > Math.hypot(...far)) far = d;
  let hx = 0, hy = 0;
  for (const d of across) { const s = d[0] * far[0] + d[1] * far[1] < 0 ? -1 : 1; hx += d[0] * s; hy += d[1] * s; }
  const l = Math.hypot(hx, hy) * (hx < 0 ? -1 : 1) || 1, c = middle(both);
  hx /= l; hy /= l;
  const upright = ([x, y]: Point): Point => [(x - c[0]) * hx + (y - c[1]) * hy, (y - c[1]) * hx - (x - c[0]) * hy];
  const up = both.map(upright);
  const target = up.map((p, i): Point => [(p[0] - up[mirror[i]][0]) / 2, (p[1] + up[mirror[i]][1]) / 2]);
  const size = spread(target, [0, 0]);
  const uneven = Math.max(...source.map((p, i) => { const q = upright(p); return Math.max(Math.abs(q[0] - target[i][0]), Math.abs(q[1] - target[i][1])); })) / size;
  return { source, target, uneven };
}

let shapes: Record<Kind, Float32Array[]> | undefined;
function library(kind: Kind): Float32Array[] {
  if (!shapes) {
    const all = new Int8Array(bytes(SHAPES_INT8).buffer);
    let at = 0;
    shapes = Object.fromEntries((Object.keys(SHAPES.count) as Kind[]).map((k) => [k, Array.from({ length: SHAPES.count[k] }, () => {
      const n = plan[k].n * 2, s = Float32Array.from(all.subarray(at, at + n), (v) => v / SHAPES.scale);
      at += n;
      return s;
    })])) as Record<Kind, Float32Array[]>;
  }
  return shapes[kind];
}

/** Trekt de omtrek een beetje naar de nette stukken met de meest gelijkende vorm. strange: hoe weinig hij op iets lijkt. */
function towards(kind: Kind, line: Line): { line: Line; strange: number } {
  const c = middle(line), size = spread(line, c), q = line.map((p): Point => [(p[0] - c[0]) / size, (p[1] - c[1]) / size]);
  const near = library(kind).map((s) => {
    let d = 0;
    for (let i = 0; i < q.length; i++) d += (q[i][0] - s[i * 2]) ** 2 + (q[i][1] - s[i * 2 + 1]) ** 2;
    return { s, d: Math.sqrt(d / q.length) };
  }).sort((a, b) => a.d - b.d).slice(0, NEAR);
  const strange = near[0].d, w = near.map((x) => Math.exp(-((x.d / (strange + 0.02)) ** 2))), all = w.reduce((a, b) => a + b, 0);
  const pull = PULL * Math.max(0, Math.min(1, (0.2 - strange) / 0.05)), much = new Array<number>(q.length).fill(pull);
  // Hals en kraag zijn van het stuk zelf.
  for (const [s, f] of [["nR nL", 0], ["sR nR", 0.5], ["nL sL", 0.5]] as const) {
    const part = plan[kind].start[s];
    if (part) much.fill(pull * f, part[0], part[0] + part[1]);
  }
  return {
    strange,
    line: q.map(([x, y], i): Point => {
      let mx = 0, my = 0;
      near.forEach((n, k) => { mx += n.s[i * 2] * w[k] / all; my += n.s[i * 2 + 1] * w[k] / all; });
      return [(x + (mx - x) * much[i]) * size + c[0], (y + (my - y) * much[i]) * size + c[1]];
    }),
  };
}

/** Zachte vervorming (thin-plate spline) van doelpunten naar bronpunten; dezelfde doelpunten, steeds andere bron. */
function spline(target: Line) {
  const n = target.length, m = n + 3, A = new Float64Array(m * m), row = new Int32Array(m).map((_, i) => i);
  const bend = (d2: number) => d2 > 1e-18 ? d2 * 0.5 * Math.log(d2) : 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i * m + j] = bend((target[i][0] - target[j][0]) ** 2 + (target[i][1] - target[j][1]) ** 2) + (i === j ? SOFT : 0);
    const one = [1, target[i][0], target[i][1]];
    for (let j = 0; j < 3; j++) A[i * m + n + j] = A[(n + j) * m + i] = one[j];
  }
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r * m + c]) > Math.abs(A[p * m + c])) p = r;
    if (p !== c) {
      for (let k = 0; k < m; k++) { const t = A[c * m + k]; A[c * m + k] = A[p * m + k]; A[p * m + k] = t; }
      const t = row[c]; row[c] = row[p]; row[p] = t;
    }
    for (let r = c + 1; r < m; r++) {
      const f = A[r * m + c] /= A[c * m + c];
      if (f) for (let k = c + 1; k < m; k++) A[r * m + k] -= f * A[c * m + k];
    }
  }
  return (source: Line) => {
    const W = [0, 1].map((d) => {
      const x = new Float64Array(m);
      for (let i = 0; i < m; i++) { let s = row[i] < n ? source[row[i]][d] : 0; for (let k = 0; k < i; k++) s -= A[i * m + k] * x[k]; x[i] = s; }
      for (let i = m - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < m; k++) s -= A[i * m + k] * x[k]; x[i] = s / A[i * m + i]; }
      return x;
    });
    return {
      /** Waar de doelpunten zelf uitkomen: dicht bij de bron, maar niet precies. */
      own: (i: number): Point => [source[i][0] - SOFT * W[0][i], source[i][1] - SOFT * W[1][i]],
      at: (x: number, y: number): Point => {
        let u = W[0][n] + W[0][n + 1] * x + W[0][n + 2] * y, v = W[1][n] + W[1][n + 1] * x + W[1][n + 2] * y;
        for (let i = 0; i < n; i++) { const b = bend((x - target[i][0]) ** 2 + (y - target[i][1]) ** 2); u += b * W[0][i]; v += b * W[1][i]; }
        return [u, v];
      },
    };
  };
}

function nearest(p: Point, line: Line): Point {
  let best: Point = line[0], low = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], ex = line[i + 1][0] - a[0], ey = line[i + 1][1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / Math.max(1e-9, ex * ex + ey * ey)));
    const q: Point = [a[0] + ex * t, a[1] + ey * t], d = dist(p, q);
    if (d < low) { low = d; best = q; }
  }
  return best;
}

/** Vloeiende lijn door de punten; echte hoeken (zoom, boord) blijven scherp. */
function smooth(line: Line, n = 8): Line {
  const N = line.length, out: Line = [], sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
  const same = (u: Point, v: Point) => (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) + 1e-9) > 0.6;
  for (let i = 0; i < N; i++) {
    const p = line[(i + N - 1) % N], a = line[i], b = line[(i + 1) % N], q = line[(i + 2) % N], e = sub(b, a), long = Math.hypot(...e);
    const tangent = (ok: boolean, v: Point): Point => {
      const d: Point = ok ? [v[0] / 2, v[1] / 2] : e, f = Math.min(1, long / (Math.hypot(...d) + 1e-9));
      return [d[0] * f, d[1] * f];
    };
    const ta = tangent(same(sub(a, p), e), sub(b, p)), tb = tangent(same(e, sub(q, b)), sub(q, a));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t, h = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2];
      out.push([h[0] * a[0] + h[1] * ta[0] + h[2] * b[0] + h[3] * tb[0], h[0] * a[1] + h[1] * ta[1] + h[2] * b[1] + h[3] * tb[1]]);
    }
  }
  return out;
}

/** Kleurt een gesloten lijn in, met zachte randen (0-255). */
function paint(line: Line, w: number, h: number): Uint8Array {
  const FINE = 4, W = w + 2, sums = new Float32Array(W * h), cross: number[][] = Array.from({ length: h * FINE }, () => []);
  for (let i = 0; i < line.length; i++) {
    let a = line[i], b = line[(i + 1) % line.length];
    if (a[1] === b[1]) continue;
    if (a[1] > b[1]) [a, b] = [b, a];
    for (let r = Math.max(0, Math.ceil(a[1] * FINE - 0.5)); r < h * FINE && (r + 0.5) / FINE < b[1]; r++) {
      cross[r].push(Math.max(0, Math.min(w, a[0] + (b[0] - a[0]) * ((r + 0.5) / FINE - a[1]) / (b[1] - a[1]))));
    }
  }
  // Alleen opschrijven waar het vlak begint en ophoudt; daarna van links naar rechts optellen.
  const edge = (o: number, x: number, sign: number) => { const i = x | 0, f = x - i; sums[o + i] += sign * (1 - f); sums[o + i + 1] += sign * f; };
  cross.forEach((xs, r) => {
    xs.sort((a, b) => a - b);
    const o = (r / FINE | 0) * W;
    for (let k = 0; k + 1 < xs.length; k += 2) { edge(o, xs[k], 1); edge(o, xs[k + 1], -1); }
  });
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 0; x < w; x++) { s += sums[y * W + x]; out[y * w + x] = Math.min(255, s * 255 / FINE + 0.5); }
  }
  return out;
}

/** De foto als rood-groen-blauw; een pixel zonder stof krijgt de kleur van de dichtstbijzijnde stof, om de nieuwe vorm mee te vullen. */
function fill(p: Picture): Uint8Array {
  const { width: w, height: h, raw } = p, line = 1 + w * 4, from = new Int32Array(w * h).fill(-1), dx = new Int16Array(w * h), dy = new Int16Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (raw[y * line + 4 + x * 4] > 250) from[y * w + x] = y * w + x;
  const look = (i: number, j: number, ax: number, ay: number) => {
    if (from[j] < 0) return;
    const x = dx[j] + ax, y = dy[j] + ay;
    if (from[i] < 0 || x * x + y * y < dx[i] * dx[i] + dy[i] * dy[i]) { from[i] = from[j]; dx[i] = x; dy[i] = y; }
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (from[i] === i) continue;
      if (x) look(i, i - 1, 1, 0);
      if (y) { look(i, i - w, 0, 1); if (x) look(i, i - w - 1, 1, 1); if (x < w - 1) look(i, i - w + 1, 1, 1); }
    }
    for (let x = w - 2; x >= 0; x--) look(y * w + x, y * w + x + 1, 1, 0);
  }
  for (let y = h - 2; y >= 0; y--) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (from[i] === i) continue;
      look(i, i + w, 0, 1);
      if (x) { look(i, i + w - 1, 1, 1); look(i, i - 1, 1, 0); }
      if (x < w - 1) look(i, i + w + 1, 1, 1);
    }
    for (let x = w - 2; x >= 0; x--) look(y * w + x, y * w + x + 1, 1, 0);
  }
  const out = new Uint8Array(w * h * 3);
  for (let i = 0; i < from.length; i++) {
    const t = Math.max(0, from[i]), s = (t / w | 0) + 1 + t * 4;
    out[i * 3] = raw[s]; out[i * 3 + 1] = raw[s + 1]; out[i * 3 + 2] = raw[s + 2];
  }
  return out;
}

/** Zet de stof van de foto in de nieuwe omtrek. map: van doel (0-1) naar bronpixel. */
function draw(p: Picture, target: Line, size: number, map: (x: number, y: number) => Point): Picture {
  const GRID = 40, e = extent(target), w = Math.ceil(e.x1 * size + PAD * 2), h = Math.ceil(e.y1 * size + PAD * 2);
  const alpha = paint(smooth(target.map((q): Point => [q[0] * size + PAD, q[1] * size + PAD])), w, h);
  const gx = new Float32Array((GRID + 1) ** 2), gy = new Float32Array((GRID + 1) ** 2);
  for (let y = 0; y <= GRID; y++) {
    for (let x = 0; x <= GRID; x++) [gx[y * (GRID + 1) + x], gy[y * (GRID + 1) + x]] = map((w * x / GRID - PAD) / size, (h * y / GRID - PAD) / size);
  }
  const raw = new Uint8Array(h * (1 + w * 4)), src = fill(p), { width: sw, height: sh } = p, row = sw * 3;
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h * GRID, j = Math.min(GRID - 1, v | 0), fv = v - j;
    let o = y * (1 + w * 4) + 1;
    for (let x = 0; x < w; x++, o += 4) {
      const a = alpha[y * w + x];
      if (!a) continue;
      const u = (x + 0.5) / w * GRID, i = Math.min(GRID - 1, u | 0), fu = u - i, k = j * (GRID + 1) + i, l = k + GRID + 1;
      const sx = Math.max(1, Math.min(sw - 2.001, (gx[k] * (1 - fu) + gx[k + 1] * fu) * (1 - fv) + (gx[l] * (1 - fu) + gx[l + 1] * fu) * fv - 0.5));
      const sy = Math.max(1, Math.min(sh - 2.001, (gy[k] * (1 - fu) + gy[k + 1] * fu) * (1 - fv) + (gy[l] * (1 - fu) + gy[l + 1] * fu) * fv - 0.5));
      // Catmull-Rom over 4 x 4 pixels: blijft scherper dan gewoon middelen.
      const ix = sx | 0, iy = sy | 0, t = sx - ix, t2 = t * t, t3 = t2 * t, q = sy - iy, q2 = q * q, q3 = q2 * q;
      const a0 = -0.5 * t3 + t2 - 0.5 * t, a1 = 1.5 * t3 - 2.5 * t2 + 1, a2 = -1.5 * t3 + 2 * t2 + 0.5 * t, a3 = 0.5 * t3 - 0.5 * t2;
      const b0 = -0.5 * q3 + q2 - 0.5 * q, b1 = 1.5 * q3 - 2.5 * q2 + 1, b2 = -1.5 * q3 + 2 * q2 + 0.5 * q, b3 = 0.5 * q3 - 0.5 * q2;
      for (let c = 0, s0 = ((iy - 1) * sw + ix - 1) * 3; c < 3; c++, s0++) {
        const s1 = s0 + row, s2 = s1 + row, s3 = s2 + row;
        const n = b0 * (a0 * src[s0] + a1 * src[s0 + 3] + a2 * src[s0 + 6] + a3 * src[s0 + 9]) + b1 * (a0 * src[s1] + a1 * src[s1 + 3] + a2 * src[s1 + 6] + a3 * src[s1 + 9]) +
          b2 * (a0 * src[s2] + a1 * src[s2 + 3] + a2 * src[s2 + 6] + a3 * src[s2 + 9]) + b3 * (a0 * src[s3] + a1 * src[s3 + 3] + a2 * src[s3 + 6] + a3 * src[s3 + 9]);
        raw[o + c] = n < 0 ? 0 : n > 254.5 ? 255 : n + 0.5;
      }
      raw[o + 3] = a;
    }
  }
  return { raw, width: w, height: h };
}

/** Hoe onrustig wordt de stof? stretch: rek (logaritme), turn: verdraaiing in graden; allebei op de slechtste plekken. */
function strain(target: Line, size: number, map: (x: number, y: number) => Point) {
  const N = 24, H = 0.01, stretch: number[] = [], turn: number[] = [], e = extent(target);
  const inside = (x: number, y: number) => {
    let on = false;
    for (let i = 0, j = target.length - 1; i < target.length; j = i++) {
      const a = target[i], b = target[j];
      if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) on = !on;
    }
    return on;
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1), y = j / (N - 1);
      if (x > e.x1 || y > e.y1 || !inside(x, y)) continue;
      const l = map(x - H, y), r = map(x + H, y), u = map(x, y - H), d = map(x, y + H), f = 1 / (2 * H * size);
      const a = (r[0] - l[0]) * f, b = (d[0] - u[0]) * f, c = (r[1] - l[1]) * f, g = (d[1] - u[1]) * f;
      const p = Math.hypot(a + g, c - b) / 2, q = Math.hypot(a - g, c + b) / 2;
      stretch.push(Math.abs(Math.log(p + q)), Math.abs(Math.log(Math.max(1e-3, Math.abs(p - q)))));
      turn.push(Math.atan2(c - b, a + g) * 180 / Math.PI);
    }
  }
  const at = (v: number[], f: number) => v.sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * f))] ?? 0;
  const mid = at(turn, 0.5);
  return { stretch: at(stretch, 0.95), turn: at(turn.map((v) => Math.abs(v - mid)), 0.95) };
}

/** De mouwen in een omtrek; leeg bij een broek, rok of hemdje. put: van de maat van de omtrek naar beeldpunten. */
function sleevesOf(kind: Kind, line: Line, put: (p: Point) => Point): Sleeve[] {
  if (kind !== "t") return [];
  const at = (n: string) => put(line[Object.entries(plan.t.start).find(([k]) => k.startsWith(`${n} `))![1][0]]);
  return ["L", "R"].map((o) => ({ s: at(`s${o}`), g: at(`g${o}`), co: at(`co${o}`), ci: at(`ci${o}`), h: at(`h${o}`) }));
}

/** undefined: niet recht te hangen zonder de stof te verpesten; houd dan de gewone uitsnede. note vertelt waarom (voor tests). */
export function straighten(p: Picture, bottom: boolean, note: (s: string) => void = () => {}): Hung | undefined {
  const { edge, open } = trace(p);
  // Mist er een groot stuk stof, dan zou de nieuwe vorm dat gat met vegen vullen.
  if (edge.length < 60 || open > LIMIT.open) { note(`gat ${open.toFixed(2)}`); return undefined; }
  const box = extent(edge), long = Math.max(box.x1 - box.x0, box.y1 - box.y0);
  const found = findPoints(p.raw, p.width, p.height, 1, box);
  const own = read(edge, found, long, bottom) ?? read(edge, found, long, bottom, true);
  if (!own) { note("punten onzeker"); return undefined; }
  const { source, target: straight, uneven } = even(own.kind, own.line), { line, strange } = towards(own.kind, straight);
  const e = extent(line), size = Math.max(e.x1 - e.x0, e.y1 - e.y0), target = line.map((q): Point => [(q[0] - e.x0) / size, (q[1] - e.y0) / size]);
  // Punten mogen langs hun eigen stukje rand schuiven, zodat de print niet meetrekt.
  const solve = spline(target);
  let warp = solve(source);
  for (let round = 0, at = source.slice(); round < 4; round++) {
    let s = 0;
    const next = at.slice();
    for (const [, , n] of SEGMENTS[own.kind]) {
      const part = Array.from({ length: n + 1 }, (_, i) => source[(s + i) % source.length]);
      if (n > 2) for (let i = 1; i < n; i++) next[s + i] = nearest(warp.own(s + i), part);
      s += n;
    }
    warp = solve(at = next);
  }
  const { stretch, turn } = strain(target, fit(target, source).size, warp.at);
  const calm = stretch < LIMIT.stretch && turn < LIMIT.turn && uneven < LIMIT.uneven;
  // Met wijde mouwen lijkt een trui op niets in de bibliotheek; hangen ze straks, dan klopt de vorm weer.
  const wide = own.kind === "t" && sleevesOf("t", target, (q) => q).every(spreadOut);
  const ok = calm && strange < LIMIT.strange * (wide ? 1.7 : 1);
  note(`${ok ? "OK" : "NEE"} ${own.kind} r${stretch.toFixed(2)} z${turn.toFixed(0)} v${strange.toFixed(2)} o${uneven.toFixed(2)} g${open.toFixed(3)}`);
  // Ook een stuk dat niet recht te trekken is, laat zijn mouwen hangen.
  if (!ok) {
    const down = own.kind === "t" && strange < LIMIT.strange * 1.7 && dropSleeves(p, sleevesOf(own.kind, own.line, (q) => q));
    return down ? { hung: down, spread: p } : undefined;
  }
  const neat = draw(p, target, size, warp.at), down = dropSleeves(neat, sleevesOf(own.kind, target, ([x, y]) => [x * size + PAD, y * size + PAD]));
  return down ? { hung: down, spread: neat } : { hung: neat };
}
