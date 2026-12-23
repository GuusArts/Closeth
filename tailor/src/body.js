// Het onzichtbare lichaam waar de stof op valt. Alles in centimeters, y omhoog, z naar voren.
// Geen man of vrouw: gemiddelde maten. Een afstandsveld (SDF) zegt per punt hoe ver je van de huid bent.
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

// romp: hoogte, halve breedte, halve diepte, midden naar voren
const TORSO = [
  [78, 12, 8, -1],
  [82, 16.6, 9.6, -1.3],
  [88, 17.4, 10.6, -1.5],
  [96, 16.4, 10, -0.8],
  [106, 14.4, 9.4, 0.2],
  [114, 14.8, 9.9, 0.3],
  [122, 16.2, 11, 0.3],
  [129, 17, 11.4, 0],
  [134.5, 17.2, 10.6, -0.6],
  [139, 15.6, 8.8, -1.2],
  [142.6, 11.8, 6.8, -1.6],
  [145.6, 8, 5.9, -1.6],
  [149, 6.2, 5.8, -1.2],
  [156, 5.7, 5.7, -0.4],
  [162, 5.6, 5.8, 0.4],
];
// onder een trui, rok of jurk tellen de benen als één kolom; anders glipt de zoom ertussen
const HULL = [[8, 14, 7, -1.2], [30, 14.6, 7.4, -0.8], [47, 15, 8, -0.4], [64, 16.6, 9.2, -1], [78, 17.5, 10.2, -1.4], ...TORSO.slice(2)];
const SHOULDER = [16.4, 137.6, -1.2],
  UPPER = 28,
  LOWER = 26;
/** Houding: hoek van de armen met het lood. De onderarm hangt iets rechter en naar voren, zoals bij een staand mens. */
export function pose(deg = 24, fit = {}) {
  const kA = fit.arm ?? (() => 1),
    kL = fit.leg ?? (() => 1),
    kT = fit.torso ?? (() => 1);
  const a = (deg * Math.PI) / 180,
    b = (Math.max(6, deg * 0.8) * Math.PI) / 180,
    u = [Math.sin(a), -Math.cos(a), 0],
    l = [Math.sin(b) * Math.cos(0.19), -Math.cos(b) * Math.cos(0.19), Math.sin(0.19)],
    el = SHOULDER.map((v, i) => v + u[i] * UPPER);
  const point = (s, t) => {
    const p = t < UPPER ? SHOULDER.map((v, i) => v + u[i] * t) : el.map((v, i) => v + l[i] * (t - UPPER));
    p[0] *= s;
    return p;
  };
  const dir = (s, t) => {
    const k = Math.max(0, Math.min(1, (t - UPPER + 5) / 10)),
      d = u.map((v, i) => v * (1 - k) + l[i] * k),
      n = Math.hypot(...d);
    return [(d[0] / n) * s, d[1] / n, d[2] / n];
  };
  const limbs = (s) => [
    // schouder en bovenarm vullen een ruime mouw, anders valt de stof daar in een deuk
    [point(s, 0), point(s, 10), Math.max(5.2, Math.min(6.4, kA(10) * 0.95)), Math.max(Math.min(4.6, kA(10)), Math.min(5.8, kA(10) * 0.86))],
    [point(s, 10), point(s, UPPER), Math.max(Math.min(4.6, kA(10)), Math.min(5.8, kA(10) * 0.86)), Math.min(4, kA(UPPER))],
    // de hand telt mee, anders glijdt een boord van de pols
    [point(s, UPPER), point(s, UPPER + LOWER + 12), Math.min(4, kA(UPPER)), Math.min(2.5, kA(UPPER + LOWER))],
    [[8.8 * s, 86, -0.9], [9 * s, 47, 0.2], Math.min(9.3, kL(78)), Math.min(5.8, kL(47))],
    [[9 * s, 47, 0.2], [9.4 * s, 9, -1.6], Math.min(5.8, kL(47)), Math.min(3.9, kL(12))],
  ];
  const all = [...limbs(1), ...limbs(-1)],
    stub = (s) => [point(s, 0), point(s, 7), 5.3, 5];
  return {
    deg,
    point,
    dir,
    parts: all,
    kT,
    hull: !!fit.hull,
    core: [
      stub(1),
      null,
      null,
      ...(fit.hull ? [null, null] : limbs(1).slice(3)),
      stub(-1),
      null,
      null,
      ...(fit.hull ? [null, null] : limbs(-1).slice(3)),
    ],
  };
}

/** Waar hangt de arm? Per centimeter hoogte: midden, diepte en dikte. De stof van de romp hoort daar aan de binnenkant van te blijven. */
export function armAt(body, slack = 1.3) {
  const T = new Float32Array(170 * 3).fill(-1);
  for (let t = 8; t <= UPPER + LOWER + 12; t += 0.25) {
    const [x, y, z] = body.point(1, t),
      k = Math.round(y) * 3,
      P = body.parts[t < 10 ? 0 : t < UPPER ? 1 : 2],
      [a, b] = t < 10 ? [0, 10] : t < UPPER ? [10, UPPER] : [UPPER, UPPER + LOWER + 12],
      q = (t - a) / (b - a);
    if (k < 0 || k >= T.length) continue;
    T[k] = x;
    T[k + 1] = z;
    T[k + 2] = P[2] + (P[3] - P[2]) * q + slack;
  }
  return T;
}

function cone(p, a, b, ra, rb) {
  const bx = b[0] - a[0],
    by = b[1] - a[1],
    bz = b[2] - a[2],
    px = p[0] - a[0],
    py = p[1] - a[1],
    pz = p[2] - a[2];
  const h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
}
export function torsoAt(y, hull) {
  const T = hull ? HULL : TORSO;
  if (y <= T[0][0]) return T[0].slice(1);
  const n = T.length;
  if (y >= T[n - 1][0]) return T[n - 1].slice(1);
  let i = 1;
  while (T[i][0] < y) i++;
  const p = T[Math.max(0, i - 2)],
    a = T[i - 1],
    b = T[i],
    q = T[Math.min(n - 1, i + 1)],
    t = (y - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map((k) => {
    const m0 = ((b[k] - p[k]) / (b[0] - p[0] || 1)) * (b[0] - a[0]),
      m1 = ((q[k] - a[k]) / (q[0] - a[0] || 1)) * (b[0] - a[0]),
      t2 = t * t,
      t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1;
  });
}
/** kT(y): hoeveel smaller romp en bovenbenen hier zijn dan normaal, zodat elk kledingstuk erom past. */
export function bodyDist(p, parts, kT, hull, web) {
  const T = torsoAt(p[1], hull),
    q = kT ? kT(p[1]) : 1,
    [a, b, c] = T,
    x = p[0] / q,
    z = (p[2] - c) / q,
    k0 = Math.hypot(x / a, z / b),
    k1 = Math.hypot(x / (a * a), z / (b * b)) || 1e-6;
  let d = k0 < 1e-3 ? -Math.min(a, b) : (k0 * (k0 - 1)) / k1;
  d = Math.max(d * 0.94, (hull ? 10 : 78) - p[1], p[1] - 158);
  const r = [x, p[1], z + c];
  for (let i = 0; i < parts.length; i++) if (parts[i] && i % 5 > 2) d = smin(d, cone(r, ...parts[i]), 3);
  d *= q;
  // schouder en borst lopen vol in elkaar over: in een kuil bij de oksel zou de stof wegvallen
  for (let i = 0; i < parts.length; i++)
    if (parts[i] && i % 5 < 3)
      d = smin(d, cone(p, ...parts[i]), web ?? (i % 5 ? 4 : p[1] > 122 ? 11 : 4 + Math.max(0, (p[1] - 114) / 8) * 7));
  return d;
}

/** Afstandsveld op een raster; snel genoeg om duizenden stofpunten per stap te toetsen. */
export class Field {
  /** core: alleen romp en benen, voor de romp van een trui; de mouwen kijken naar het hele lichaam. */
  constructor(body, core = false, step = 1.6) {
    this.body = body;
    this.h = step;
    this.o = [-64, 0, -30];
    this.n = [Math.ceil(128 / step) + 1, Math.ceil(166 / step) + 1, Math.ceil(60 / step) + 1];
    const [nx, ny, nz] = this.n;
    this.d = new Float32Array(nx * ny * nz);
    let i = 0;
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++)
          this.d[i++] = bodyDist(
            [this.o[0] + x * step, this.o[1] + y * step, this.o[2] + z * step],
            core ? body.core : body.parts,
            body.kT,
            body.hull && core,
          );
  }
  /** Vorm erbij, binnen een kader: bijvoorbeeld de schoenen waar een broekspijp op rust. f(x, y, z) geeft de afstand. */
  join(f, lo, hi) {
    const [nx, ny, nz] = this.n,
      h = this.h,
      a = lo.map((v, i) => Math.max(0, Math.floor((v - this.o[i]) / h))),
      b = hi.map((v, i) => Math.min(this.n[i] - 1, Math.ceil((v - this.o[i]) / h)));
    for (let z = a[2]; z <= b[2] && z < nz; z++)
      for (let y = a[1]; y <= b[1] && y < ny; y++)
        for (let x = a[0]; x <= b[0]; x++) {
          const k = x + nx * (y + ny * z);
          this.d[k] = Math.min(this.d[k], f(this.o[0] + x * h, this.o[1] + y * h, this.o[2] + z * h));
        }
    return this;
  }
  clone() {
    const f = Object.create(Field.prototype);
    Object.assign(f, this);
    f.d = this.d.slice();
    return f;
  }
  /** Laag erbij: de volgende laag moet ook om deze stof heen. N: normalen naar buiten, zodat "binnen de stof" ook echt binnen telt. */
  wrap(pos, N, thick = 0.5, use) {
    const h = this.h,
      [nx, ny, nz] = this.n,
      R = 3,
      near = new Map();
    for (let i = 0; i < pos.length; i += 3) {
      if (use && !use(i / 3)) continue;
      const x = pos[i],
        y = pos[i + 1],
        z = pos[i + 2],
        gx = Math.round((x - this.o[0]) / h),
        gy = Math.round((y - this.o[1]) / h),
        gz = Math.round((z - this.o[2]) / h);
      for (let c = -R; c <= R; c++)
        for (let b = -R; b <= R; b++)
          for (let a = -R; a <= R; a++) {
            const X = gx + a,
              Y = gy + b,
              Z = gz + c;
            if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
            const k = X + nx * (Y + ny * Z),
              dx = this.o[0] + X * h - x,
              dy = this.o[1] + Y * h - y,
              dz = this.o[2] + Z * h - z,
              d = dx * dx + dy * dy + dz * dz,
              e = near.get(k);
            if (e === undefined || d < e[0]) near.set(k, [d, dx * N[i] + dy * N[i + 1] + dz * N[i + 2]]);
          }
    }
    for (const [k, [d, s]] of near) {
      const l = Math.sqrt(d),
        v = s < 0 ? Math.max(-l, s * 1.0) : l > 2.2 ? l : Math.max(s, l * 0.6);
      if (v - thick < this.d[k]) this.d[k] = v - thick;
    }
  }
}

/** Halve omtrek van romp en benen per hoogte: de lengte van een touwtje eromheen, gemeten aan het afstandsveld zelf. */
const GIRTH = {};
const G0 = 62,
  G1 = 134,
  GS = 4;
function girths(hull) {
  if (GIRTH[hull]) return GIRTH[hull];
  const core = pose(20, { hull }).core,
    A = 48,
    out = [];
  for (let y = G0; y <= G1; y += GS) {
    const h = new Float32Array(A).fill(-1e9);
    for (let x = -26; x <= 26; x += 1.3)
      for (let z = -18; z <= 18; z += 1.3) {
        const d = bodyDist([x, y, z], core, null, hull);
        if (d > 1.5 || d < -3) continue;
        for (let k = 0; k < A; k++) {
          const t = (k / A) * 2 * Math.PI,
            v = x * Math.cos(t) + z * Math.sin(t) - d;
          if (v > h[k]) h[k] = v;
        }
      }
    out.push((h.reduce((s, v) => s + v, 0) * Math.PI) / A);
  }
  return (GIRTH[hull] = out);
}
/** Per hoogte telt het nauwste kledingstuk. lists: [[hoogte, halve omtrek]]. */
export function fitTorso(lists, hull = false, ease = 0.95) {
  const g = girths(hull),
    k = [];
  for (let y = 60; y <= 160; y++) {
    const t = Math.max(0, Math.min(g.length - 1.001, (y - G0) / GS)),
      gy = g[t | 0] + (g[(t | 0) + 1] - g[t | 0]) * (t % 1);
    let m = 1;
    if (y <= G1)
      for (const L of lists)
        for (let i = 1; i < L.length; i++) {
          const p = L[i - 1],
            q = L[i];
          if ((y - p[0]) * (y - q[0]) <= 0) {
            const w = p[1] + (q[1] - p[1]) * (q[0] === p[0] ? 0 : (y - p[0]) / (q[0] - p[0]));
            m = Math.min(m, (w * ease - 1.1) / gy);
          }
        }
    k.push(Math.max(0.5, m));
  }
  const lo = k.map((_, i) => Math.min(...k.slice(Math.max(0, i - 5), i + 6))),
    s = lo.map((_, i) => {
      const w = lo.slice(Math.max(0, i - 4), i + 5);
      return w.reduce((a, b) => a + b, 0) / w.length;
    });
  return (y) => {
    const t = Math.max(0, Math.min(s.length - 1.001, y - 60)),
      i = t | 0;
    return s[i] + (s[i + 1] - s[i]) * (t - i);
  };
}
const table = (L, ease, r) => (t) => {
  let m = Infinity;
  for (const l of L) {
    let best = null;
    for (const p of l) if (best === null || Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
    if (best && Math.abs(best[0] - t) < 9) m = Math.min(m, (best[1] / Math.PI) * ease - r);
  }
  return Math.max(1.4, m);
};
export const bodyFor = (cloths, deg, hull = !cloths.some((c) => c.kind === "trousers")) =>
  pose(deg, {
    hull,
    torso: fitTorso(
      cloths.filter((c) => c.girths.torso).map((c) => c.girths.torso),
      hull,
    ),
    arm: table(
      cloths.filter((c) => c.girths.arm).map((c) => c.girths.arm),
      0.93,
      0.3,
    ),
    leg: table(
      cloths.filter((c) => c.girths.leg).map((c) => c.girths.leg),
      0.93,
      0.3,
    ),
  });
