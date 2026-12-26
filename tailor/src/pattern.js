// Van foto naar naaipatroon. De foto van een plat liggend kledingstuk ís bijna het patroon: we leggen er een
// raster overheen (romp voor en achter, mouwen of pijpen), met de herkenningspunten als houvast.
import { pose, torsoAt } from "./body.js";
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
  dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Punt uit een raster, ook halverwege twee vakjes. */
const at = (G, i, j) => {
  const a = i | 0,
    b = j | 0;
  if (a === i && b === j) return G[a][b];
  const c = a === i ? a : a + 1,
    d = b === j ? b : b + 1;
  return [0, 1].map((k) => (G[a][b][k] + G[c][b][k] + G[a][d][k] + G[c][d][k]) / 4);
};

/** Verdeelt een pad van punten in n gelijke stukken. */
export function spread(path, n) {
  const s = [0];
  for (let i = 1; i < path.length; i++) s.push(s[i - 1] + dist(path[i], path[i - 1]));
  const L = s[s.length - 1] || 1,
    out = [];
  let k = 1;
  for (let i = 0; i <= n; i++) {
    const t = (L * i) / n;
    while (k < path.length - 1 && s[k] < t) k++;
    out.push(lerp(path[k - 1], path[k], (t - s[k - 1]) / (s[k] - s[k - 1] || 1)));
  }
  return out;
}
/** Als spread, maar met eigen verdeling f(0..1) → 0..1. */
const sample = (path, n, f) => {
  const F = spread(path, n * 8);
  return [...Array(n + 1)].map((_, i) => {
    const q = Math.max(0, Math.min(n * 8, f(i / n) * n * 8)),
      k = Math.min(n * 8 - 1, q | 0);
    return lerp(F[k], F[k + 1], q - k);
  });
};
/** Vloeiende kromme door de punten (Catmull-Rom). */
export function curve(P, n = 40) {
  if (P.length < 3) return spread(P, n);
  const o = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p = P[i - 1] || [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]],
      a = P[i],
      b = P[i + 1],
      q = P[i + 2] || [2 * b[0] - a[0], 2 * b[1] - a[1]];
    for (let k = 0; k < 12; k++) {
      const t = k / 12,
        t2 = t * t,
        t3 = t2 * t;
      o.push(
        [0, 1].map(
          (c) =>
            0.5 * (2 * a[c] + (b[c] - p[c]) * t + (2 * p[c] - 5 * a[c] + 4 * b[c] - q[c]) * t2 + (3 * a[c] - p[c] - 3 * b[c] + q[c]) * t3),
        ),
      );
    }
  }
  o.push(P[P.length - 1]);
  return spread(o, n);
}
/** Schuift een randlijn naar de echte rand van de uitsnede, binnen r punten. side: aan welke kant de stof zit. */
export function snap(path, inside, r) {
  const n = path.length,
    off = new Float32Array(n),
    nor = [];
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)],
      b = path[Math.min(n - 1, i + 1)],
      l = dist(a, b) || 1,
      nx = -(b[1] - a[1]) / l,
      ny = (b[0] - a[0]) / l;
    nor.push([nx, ny]);
    let best = null;
    for (let t = -r; t <= r; t++) {
      const A = inside(path[i][0] + nx * (t - 0.5), path[i][1] + ny * (t - 0.5)),
        B = inside(path[i][0] + nx * (t + 0.5), path[i][1] + ny * (t + 0.5));
      if (A !== B && (best === null || Math.abs(t) < Math.abs(best))) best = t;
    }
    off[i] = best === null ? NaN : best;
  }
  for (let i = 0; i < n; i++)
    if (Number.isNaN(off[i])) {
      let l = i,
        q = i;
      while (l >= 0 && Number.isNaN(off[l])) l--;
      while (q < n && Number.isNaN(off[q])) q++;
      const e = Math.min(i - l, q - i);
      off[i] = -1e6 + e;
    }
  const ok = (i) => off[i] > -1e5,
    get = (i) => (ok(i) ? off[i] : 0),
    out = [];
  for (let i = 0; i < n; i++) {
    let s = 0,
      w = 0;
    for (let k = -2; k <= 2; k++) {
      const j = i + k;
      if (j < 0 || j >= n) continue;
      const g = Math.exp((-k * k) / 3);
      s += get(j) * g;
      w += g;
    }
    const f = Math.min(1, i / 2, (n - 1 - i) / 2);
    const o = (s / w) * (0.35 + 0.65 * f);
    out.push([path[i][0] + nor[i][0] * o, path[i][1] + nor[i][1] * o]);
  }
  return out;
}
/** Vult een vlak tussen vier randen (Coons). bottom/top lopen links→rechts, left/right van onder naar boven. */
function fill(bottom, top, left, right) {
  const nu = bottom.length - 1,
    nv = left.length - 1,
    G = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu,
      col = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      col.push(
        [0, 1].map(
          (c) =>
            (1 - v) * bottom[i][c] +
            v * top[i][c] +
            (1 - u) * left[j][c] +
            u * right[j][c] -
            ((1 - u) * (1 - v) * bottom[0][c] + u * (1 - v) * bottom[nu][c] + (1 - u) * v * top[0][c] + u * v * top[nu][c]),
        ),
      );
    }
    G.push(col);
  }
  return G;
}

export class Builder {
  constructor() {
    this.g = [];
    this.seamPaths = [];
    this.p = [];
    this.a = [];
    this.b = [];
    this.rest = [];
    this.soft = [];
    this.panels = [];
    this.woven = [];
    this.seen = new Map();
  }
  vert(x, y, z, g = 0) {
    this.p.push(x, y, z);
    this.g.push(g);
    return this.p.length / 3 - 1;
  }
  link(i, j, l, s) {
    if (i === j) return;
    const k = i < j ? i * 65536 + j : j * 65536 + i;
    if (this.seen.has(k)) return;
    this.seen.set(k, this.a.length);
    this.a.push(i);
    this.b.push(j);
    this.rest.push(l);
    this.soft.push(s);
  }
  /** Draden, schuin en buigen, met lengtes uit het (rechtgetrokken) patroon Q: een raster punten, of een functie die de afstand geeft. */
  weave(ids, Q, m) {
    const nu = ids.length - 1,
      nv = ids[0].length - 1,
      d = typeof Q === "function" ? Q : (i, j, k, l) => dist(at(Q, i, j), at(Q, k, l)),
      L = (i, j, k, l, s) => {
        if (k < 0 || l < 0 || k > nu || l > nv) return;
        this.link(ids[i][j], ids[k][l], d(i, j, k, l), s);
      };
    this.woven.push({ ids, d, m });
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        L(i, j, i + 1, j, m.stretch);
        L(i, j, i, j + 1, m.stretch);
      }
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        L(i, j, i + 1, j + 1, m.shear);
        L(i, j, i + 1, j - 1, m.shear);
        L(i, j, i + 2, j, m.bend);
        L(i, j, i, j + 2, m.bend);
        if (m.core) {
          // tussenvoering: een colbert of winterjas houdt zijn vorm over een langer stuk
          L(i, j, i + 4, j, m.core);
          L(i, j, i, j + 4, m.core);
        }
      }
  }
  /** o: draairichting (buitenkant), face: 1 = kant van de foto, -1 = achterkant, open: randen waar je naar binnen kijkt. */
  panel(name, ids, uv, o, face, open) {
    this.panels.push({ name, ids, uv, o, face, open });
  }
  /** Over een naad heen buigt stof net zo soepel als ernaast; zonder dit staat elke naad als een vouw omhoog. */
  seams(s) {
    const at = new Map(),
      R = (i, j) => {
        const k = this.seen.get(i < j ? i * 65536 + j : j * 65536 + i);
        return k === undefined ? null : this.rest[k];
      };
    const own = this.panels.map((P) => new Set(P.ids.flat()));
    this.panels.forEach((P, q) => {
      const I = P.ids,
        a = I.length - 1,
        c = I[0].length - 1,
        add = (v, w) => {
          if (!at.has(v)) at.set(v, []);
          at.get(v).push([q, w]);
        };
      for (let i = 0; i <= a; i++) {
        add(I[i][0], I[i][1]);
        add(I[i][c], I[i][c - 1]);
      }
      for (let j = 0; j <= c; j++) {
        add(I[0][j], I[1][j]);
        add(I[a][j], I[a - 1][j]);
      }
    });
    for (const [v, L] of at)
      for (let x = 0; x < L.length; x++)
        for (let y = x + 1; y < L.length; y++) {
          if (L[x][0] === L[y][0] || own[L[y][0]].has(L[x][1]) || own[L[x][0]].has(L[y][1])) continue;
          const p = R(v, L[x][1]),
            q = R(v, L[y][1]);
          if (p !== null && q !== null) this.link(L[x][1], L[y][1], (p + q) * 0.99, s);
        }
  }
  done(extra) {
    return {
      group: Uint8Array.from(this.g),
      seams: this.seamPaths,
      pos: Float32Array.from(this.p),
      a: Int32Array.from(this.a),
      b: Int32Array.from(this.b),
      rest: Float32Array.from(this.rest),
      soft: Float32Array.from(this.soft),
      panels: this.panels,
      woven: this.woven,
      ...extra,
    };
  }
}
export const STOF = {
  dun: { stretch: 2e-8, shear: 6e-6, bend: 2.5e-5 },
  tricot: { stretch: 6e-8, shear: 8e-6, bend: 1.2e-5 },
  stevig: { stretch: 1e-8, shear: 2e-6, bend: 2e-6 },
  denim: { stretch: 1e-8, shear: 2e-6, bend: 3e-6 },
  colbert: { stretch: 1e-8, shear: 2e-6, bend: 1.4e-6, core: 1.5e-6 },
  dik: { stretch: 1e-8, shear: 1.5e-6, bend: 8e-7, core: 8e-7 },
};
/** Hoe elke stof valt: vloeiend als satijn, of stug als leer. Klein getal is stijf. thick: dikte in cm. */
export const VALT = {
  satijn: { stretch: 2e-8, shear: 1e-5, bend: 2.5e-5, thick: 0.28 },
  katoen: { stretch: 1e-8, shear: 3e-6, bend: 5e-6, thick: 0.32 },
  linnen: { stretch: 1e-8, shear: 3e-6, bend: 3.5e-6, thick: 0.35 },
  jersey: { stretch: 3e-8, shear: 5e-6, bend: 3.5e-6, thick: 0.45 },
  brei: { stretch: 5e-8, shear: 7e-6, bend: 3.5e-6, thick: 0.8 },
  nylon: { stretch: 1e-8, shear: 2.5e-6, bend: 5e-6, thick: 0.4 },
  keper: { stretch: 1e-8, shear: 2e-6, bend: 2.4e-6, thick: 0.35 },
  corduroy: { stretch: 1e-8, shear: 2e-6, bend: 1.8e-6, thick: 0.5 },
  denim: { stretch: 1e-8, shear: 1.6e-6, bend: 1.8e-6, core: 3e-6, thick: 0.42 },
  tweed: { stretch: 1e-8, shear: 2e-6, bend: 1.3e-6, core: 1.5e-6, thick: 0.7 },
  suede: { stretch: 1e-8, shear: 1.6e-6, bend: 1.1e-6, core: 1.2e-6, thick: 0.5 },
  leer: { stretch: 1e-8, shear: 1.2e-6, bend: 7e-7, core: 7e-7, thick: 0.5 },
  dons: { stretch: 1e-8, shear: 1.5e-6, bend: 8e-7, core: 8e-7, thick: 1.2 },
};

const mirror = (G, ax) =>
  G.map((col, i) =>
    col.map((p, j) => {
      const q = G[G.length - 1 - i][j];
      return [(p[0] + 2 * ax - q[0]) / 2, (p[1] + q[1]) / 2];
    }),
  );
const ring = (w) => {
  // ellips met omtrek 2w rond een lichaam met verhouding r
  return (r) => {
    const k = Math.PI * (3 * (1 + r) - Math.sqrt((3 + r) * (1 + 3 * r)));
    const A = (2 * w) / k;
    return [A, A * r];
  };
};

/** T-shirt, trui, overhemd, jas, vest, jurk. L: punten in beeldpunten. */
export function top(L, inside, o = {}) {
  const chest = o.chest ?? 51,
    cell = o.cell ?? 1.75,
    m = o.stof ?? STOF.tricot,
    broad = dist(L.aL, L.aR) / dist(L.sL, L.sR),
    // op een hanger draait de zijkant weg van de camera: dan is de foto smaller dan de stof echt is
    px = broad >= 1.08 ? chest / dist(L.aL, L.aR) : Math.min(chest / dist(L.aL, L.aR), (chest * 0.875) / dist(L.sL, L.sR)),
    wide = chest / (dist(L.aL, L.aR) * px),
    R = Math.round(dist(L.aL, L.aR) * 0.07);
  const len = (P) => {
    let s = 0;
    for (let i = 1; i < P.length; i++) s += dist(P[i], P[i - 1]);
    return s * px;
  };
  const N = 2 * Math.round(chest / cell / 2),
    sideL = [L.hL, ...(L.wL ? [L.wL] : []), L.aL],
    sideR = [L.hR, ...(L.wR ? [L.wR] : []), L.aR];
  const Ja = Math.max(6, Math.round((len(sideL) + len(sideR)) / 2 / cell)),
    K = Math.max(7, Math.round((((dist(L.aL, L.sL) + dist(L.aR, L.sR)) / 2) * px) / cell)),
    M = Ja + K;
  const free = (P, n) => snap(curve(P, n), inside, R);
  const left = [...free(sideL, Ja), ...curve([L.aL, L.sL], K).slice(1)],
    right = [...free(sideR, Ja), ...curve([L.aR, L.sR], K).slice(1)];
  const bottom = free([L.hL, L.hC, L.hR], N);
  bottom[0] = left[0];
  bottom[N] = right[0];
  const neck = dist(L.nL, L.nR) * px,
    sh = ((dist(L.sL, L.nL) + dist(L.sR, L.nR)) / 2) * px,
    In = Math.max(3, Math.min(N / 2 - 3, Math.round((N * sh) / (2 * sh + neck))));
  const shL = free([L.sL, L.nL], In),
    shR = free([L.nR, L.sR], In);
  shL[0] = L.sL;
  shR[In] = L.sR;
  const vee = o.vee ?? 0.5,
    nf = (() => {
      const q = [];
      for (let i = 0; i <= 24; i++) {
        const t = (i / 24) * 2 - 1,
          w = Math.abs(t),
          d = (1 - vee) * Math.sqrt(Math.max(0, 1 - w ** 2.2)) + vee * (1 - w),
          base = lerp(L.nL, L.nR, i / 24),
          mid = [(L.nL[0] + L.nR[0]) / 2, (L.nL[1] + L.nR[1]) / 2];
        q.push([base[0] + (L.nF[0] - mid[0]) * d, base[1] + (L.nF[1] - mid[1]) * d]);
      }
      return spread(q, N - 2 * In);
    })();
  const nb = curve([L.nL, o.collar ? [(L.nL[0] + L.nR[0]) / 2, (L.nL[1] + L.nR[1]) / 2 + 1.6 / px] : L.nB, L.nR], N - 2 * In);
  const topF = [...shL, ...nf.slice(1, -1), ...shR],
    topB = [...shL, ...nb.slice(1, -1), ...shR];
  const GF = fill(bottom, topF, left, right),
    GB = fill(bottom, topB, left, right);
  const ax = (L.nL[0] + L.nR[0] + L.sL[0] + L.sR[0] + L.aL[0] + L.aR[0] + L.hL[0] + L.hR[0]) / 8,
    y0 = (L.nL[1] + L.nR[1]) / 2;
  const cm = (G) =>
      mirror(G, ax).map((c) =>
        c.map((p, j) => [(p[0] - ax) * px * (1 + (wide - 1) * (j <= Ja ? 1 : (1 - (j - Ja) / K) ** 0.7)), (p[1] - y0) * px]),
      ),
    QF = cm(GF),
    QB = cm(GB);
  const B = new Builder(),
    up = 146.8 + (o.lift ?? 0);
  // beginstand: de romp als ringen om het lichaam
  const place = (q, W, s, seam, high) => {
    const y = up - q[1],
      [A, Bz, cz] = torsoAt(Math.min(146, y), true),
      [ra, rb] = ring(Math.max(W * 1.08 * (o.ease ?? 1), 1))(Math.min(0.8, Bz / A));
    const t = Math.max(-1, Math.min(1, q[0] / W)),
      th = (t * Math.PI) / 2;
    const flat = Math.max(0, high);
    return [
      Math.sin(th) * ra * (1 - flat) + q[0] * flat,
      y,
      cz * (1 - flat * 0.3) + (seam ? 0 : s * Math.cos(th) * (rb * (1 - flat) + 6.5 * flat)),
    ];
  };
  const ids = (s) =>
    (s > 0 ? QF : QB).map((c, i) =>
      c.map((q, j) => {
        const welded = ((i === 0 || i === N) && (j <= Ja || j === M)) || (j === M && (i <= In || i >= N - In));
        if (s < 0 && welded) return TF[i][j];
        const Q = s > 0 ? QF : QB,
          W = Math.max(Math.abs(Q[0][j][0]), Math.abs(Q[N][j][0]));
        return B.vert(...place(q, W, s, welded, j > Ja ? ((j - Ja) / K) ** 1.3 : 0));
      }),
    );
  const TF = ids(1),
    TB = ids(-1);
  const c0 = N / 2;
  let tie;
  B.weave(TB, QB, m);
  if (o.open) {
    // jas los: het voorpand wordt in het midden gedeeld en valt open
    const col = TF[c0].map((v, j) => {
        const k = B.vert(...B.p.slice(v * 3, v * 3 + 3));
        B.p[v * 3] -= 1.6;
        B.p[k * 3] += 1.6;
        return k;
      }),
      A = TF.slice(0, c0 + 1),
      Z = [col, ...TF.slice(c0 + 1)];
    tie = col.map((k, j) => [TF[c0][j], k, (o.gap ?? 15) * (1 - 0.45 * (j / M))]);
    B.weave(A, QF.slice(0, c0 + 1), m);
    B.weave(Z, QF.slice(c0), m);
    B.panel("voorL", A, GF.slice(0, c0 + 1), 1, 1, [
      ["j", 0, 0, c0],
      ["j", M, In, c0],
      ["i", c0, 0, M],
    ]);
    B.panel("voorR", Z, GF.slice(c0), 1, 1, [
      ["j", 0, 0, N - c0],
      ["j", M, 0, N - In - c0],
      ["i", 0, 0, M],
    ]);
  } else {
    B.weave(TF, QF, m);
    B.panel("voor", TF, GF, 1, 1, [
      ["j", 0, 0, N],
      ["j", M, In, N - In],
    ]);
  }
  B.panel("achter", TB, GB, -1, -1, [
    ["j", 0, 0, N],
    ["j", M, In, N - In],
  ]);
  // mouwen: een buis van armsgat tot boord
  const lean = (q) => {
    const m = lerp(L["s" + q], L["a" + q], 0.5),
      c = lerp(L["co" + q], L["ci" + q], 0.5);
    return (Math.atan2(Math.abs(c[0] - m[0]), Math.max(1, c[1] - m[1])) * 180) / Math.PI;
  };
  const bare = o.sleeveless || !L.coL || ((dist(L.sL, L.coL) + dist(L.sR, L.coR)) / 2) * px < 5,
    long = bare ? 0 : ((dist(L.sL, L.coL) + dist(L.sR, L.coR)) / 2) * px;
  const deg = o.arm ?? (bare ? 16 : Math.max(13, Math.min(27, 9 + (0.4 * (lean("L") + lean("R"))) / 2))),
    body = pose(deg);
  let arm = null,
    cuffs;
  if (!bare) {
    const S = Math.max(4, Math.round((((dist(L.sL, L.coL) + dist(L.aL, L.ciL) + dist(L.sR, L.coR) + dist(L.aR, L.ciR)) / 4) * px) / cell));
    // de buitenkant van de mouw is langer dan de binnenkant: dat verschil D zit bovenaan bij het armsgat en loopt daarna weg
    const run = (P) => P.slice(1).reduce((a, p, i) => a + dist(p, P[i]), 0),
      path = (q, z, n) =>
        free(
          [L[(z ? "s" : "a") + q], ...(L["e" + (z ? "o" : "i") + q] ? [L["e" + (z ? "o" : "i") + q]] : []), L["c" + (z ? "o" : "i") + q]],
          n,
        );
    const Lw = ((run(path("L", 1, 40)) + run(path("R", 1, 40))) / 2) * px,
      // hoe breder de schouders, hoe lager de mouw begint en hoe minder arm er over is
      lang = 53 - Math.max(0, (dist(L.sL, L.sR) * px) / 2 - 19.5),
      // te lang voor deze armen? Dan neemt de kleermaker de mouw in; een beetje extra blijft over voor plooien
      kort = Lw > lang ? (lang + Math.min(3, (Lw - lang) * 0.15)) / Lw : 1,
      Lo = Lw * kort,
      Li = ((run(path("L", 0, 40)) + run(path("R", 0, 40))) / 2) * px * kort,
      gat = ((dist(L.aL, L.sL) + dist(L.aR, L.sR)) / 2) * px,
      D0 = Math.max(0.25 * gat, Math.min(0.72 * gat, Lo - Li, Lo * 0.5));
    const fall = (l) => {
        const t = Math.min(1, ((l / S) * Lo) / Math.max(16, D0 * 1.9));
        return 1 - t * t * (3 - 2 * t);
      },
      flat = (s) => {
        const q = s < 0 ? "L" : "R",
          out = path(q, 1, S),
          inn = sample(path(q, 0, 40), S, (t) => (t * Lo + D0 * fall(t * S) - D0) / (Lo - D0)),
          cuff = free([L["ci" + q], L["co" + q]], K),
          cap = (s < 0 ? left : right).slice(Ja, Ja + K + 1);
        inn[0] = cap[0];
        out[0] = cap[K];
        cuff[0] = inn[S];
        cuff[K] = out[S];
        return fill(cap, cuff, inn, out);
      }; // [k onder→boven][l]
    const GL = flat(-1),
      GR = flat(1),
      QL = GL.map((c) => c.map((p) => [p[0] * px, p[1] * px])),
      QR = GR.map((c) => c.map((p) => [p[0] * px, p[1] * px]));
    // het rechtgetrokken mouwpatroon: gemiddelde van links en rechts, zonder de knik van een gebogen elleboog.
    // Elke ring l heeft een breedte W en staat een stuk D scheef (bovenaan volgt hij het armsgat, verderop staat hij recht op de arm).
    // V is de breedte dwars op de arm; een ring die scheef staat is in de foto langer dan de mouw breed is.
    const D = [...Array(S + 1)].map((_, l) => D0 * fall(l)),
      wd = D.map((d, l) => Math.sqrt(Math.max(9, ((dist(QL[0][l], QL[K][l]) + dist(QR[0][l], QR[K][l])) / 2) ** 2 - d * d))),
      calm = wd.map((_, l) => {
        let a = 0,
          b = 0;
        for (let k = -6; k <= 6; k++)
          if (l + k > 0 && l + k <= S) {
            const g = Math.exp((-k * k) / 12);
            a += wd[l + k] * g;
            b += g;
          }
        return a / b;
      });
    const low = calm.slice(Math.min(S, Math.ceil(S * 0.4))),
      big = Math.max(1, Math.min(2.2, (o.sleeve ?? 12.5) / (low.reduce((a, b) => a + b, 0) / low.length)));
    const V = calm.map((v, l) => {
        const f = fall(l),
          w = v * big;
        return l ? w * (1 - f) + Math.max(0.66 * gat, Math.min(0.78 * gat, w)) * f : Math.sqrt(gat * gat - D0 * D0);
      }),
      yo = (l) => (Lo * l) / S,
      yi = (l) => yo(l) + D[l];
    const Qm = [...Array(K + 1)].map((_, k) => V.map((w, l) => [(k / K - 0.5) * w, yi(l) + ((yo(l) - yi(l)) * k) / K]));
    arm = V.map((w, l) => [2.5 + (yi(l) + yo(l)) / 2, w]).slice(1);
    cuffs = { at: 58.5, rows: [] };
    for (const s of [-1, 1]) {
      const G = s < 0 ? GL : GR,
        i = s < 0 ? 0 : N,
        F = [],
        Bk = [];
      for (let k = 0; k <= K; k++) {
        F.push([]);
        Bk.push([]);
        for (let l = 0; l <= S; l++) {
          if (l === 0) {
            F[k].push(TF[i][Ja + k]);
            Bk[k].push(TB[i][Ja + k]);
            continue;
          }
          const r = (V[l] / Math.PI) * (o.ease ?? 1),
            th = (k / K) * Math.PI - Math.PI / 2,
            t = 2.5 + Qm[k][l][1],
            c = body.point(s, t),
            d = body.dir(s, t),
            e = [-d[1] * s, d[0] * s, 0],
            el = Math.hypot(...e),
            f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]].map((v) => (v / el) * s * -1),
            hy = (Math.sin(th) * r) / el,
            hz = Math.cos(th) * r;
          const P = (z) => [0, 1, 2].map((q) => c[q] + e[q] * hy + f[q] * z * hz * (f[2] < 0 ? -1 : 1));
          const id = B.vert(...P(1), 1);
          F[k].push(id);
          Bk[k].push(k === 0 || k === K ? id : B.vert(...P(-1), 1));
        }
      }
      // elke ring mag een eind opstropen, maar blijft in volgorde: anders slaat de boord binnenstebuiten
      for (let l = S; l > S * 0.45; l--) cuffs.rows.push([s, [...F.map((c) => c[l]), ...Bk.map((c) => c[l])], (yo(S) - yo(l)) * 0.62]);
      B.weave(F, Qm, m);
      B.weave(Bk, Qm, m);
      B.panel("mouw" + s, F, G, -s, 1, [["j", S, 0, K]]);
      B.panel("mouwachter" + s, Bk, G, s, -1, [["j", S, 0, K]]);
    }
  } else
    for (const p of B.panels) {
      // bij een open jas heeft elk voorpand maar één armsgat
      const n = p.ids.length - 1;
      if (p.name !== "voorR") p.open.push(["i", 0, Ja, M]);
      if (p.name !== "voorL") p.open.push(["i", n, Ja, M]);
    }
  B.seams(m.bend * 0.6);
  const row = (I, j, a, b) => {
    const q = [];
    for (let i = a; i <= b; i++) q.push(I[i][j]);
    return q;
  };
  for (const i of [0, N]) {
    if (!bare) B.seamPaths.push([...TF[i].slice(Ja), ...TB[i].slice(Ja, M).reverse()]);
    B.seamPaths.push(TF[i].slice(0, Ja + 1));
  }
  B.seamPaths.push(row(TF, M, 0, In), row(TF, M, N - In, N));
  // de schoudernaden blijven boven de schouders: een open jas glijdt er anders aan één kant af
  const yoke = [...row(TF, M, 0, In), ...row(TF, M, N - In, N)].map((i) => [i, B.p[i * 3]]);
  const torso = QF[0].map((q, j) => [up - (q[1] + QF[N][j][1]) / 2, QF[N][j][0] - q[0]]).filter((_, j) => j <= Ja);
  return B.done({
    tie,
    yoke,
    cuffs,
    girths: { torso, arm },
    sides: [left, right],
    box: [Math.min(L.aL[0], L.hL[0]), Math.max(L.aL[1], L.nF[1]), Math.max(L.aR[0], L.hR[0]), Math.max(L.hC[1], (L.hL[1] + L.hR[1]) / 2)],
    kind: "top",
    collar: o.collar,
    deg,
    bare,
    px,
    ax,
    y0,
    neck: { TF, TB, In, N, M },
  });
}

/** Broek en korte broek. */
export function trousers(L, inside, o = {}) {
  const waist = o.waist ?? 41,
    cell = o.cell ?? 1.8,
    m = o.stof ?? STOF.denim,
    px = waist / dist(L.wL, L.wR),
    R = Math.round(dist(L.wL, L.wR) * 0.07);
  const free = (P, n) => snap(curve(P, n), inside, R),
    len = (P) => P.slice(1).reduce((s, p, i) => s + dist(p, P[i]), 0) * px;
  const n = Math.max(8, Math.round((dist(L.cr, L.hipL) * px) / cell)),
    N = 2 * n; // kolommen per helft
  const hi = (s) => L["hip" + s],
    rise = Math.max(7, Math.round(((len([L.wL, hi("L")]) + len([L.wR, hi("R")])) / 2 / cell) * 1.0)),
    // op de foto te kort voor een lange broek (grote maat, schuin van boven gefotografeerd)? Dan uitleggen tot de enkel
    inseam = (len([L.cr, L.kiL, L.hiL]) + len([L.cr, L.kiR, L.hiR])) / 2,
    riseLen = (len([L.wL, L.hipL]) + len([L.wR, L.hipR])) / 2,
    wy = o.waistY ?? Math.max(92, Math.min(109, 75.5 + riseLen)),
    crY = wy - riseLen * 0.98,
    // een smalle pijp past niet over de schoen en stopt bij de enkel
    zoom = ((dist(L.hiL, L.hoL) + dist(L.hiR, L.hoR)) / 2) * px,
    smal = Math.max(0, Math.min(1, (17.5 - zoom) / 4)) * 7,
    want = o.inseam && Math.min(o.inseam, crY - 5) - smal, // hangt het kruis laag, dan is er minder pijp nodig
    cut = !want ? 1 : o.long && inseam > 32 && inseam < want ? Math.max(1, Math.min(1.9, (want - 6) / inseam)) : Math.min(1, want / inseam),
    leg = Math.round((inseam * Math.max(1, cut)) / cell);
  // elke helft: heupdeel (taille→kruis) en pijp (kruis→zoom)
  const crot = L.cr,
    wF = L.wF,
    wB = L.wB;
  const half = (s, w) => {
    const q = s < 0 ? "L" : "R",
      side = free([L["w" + q], hi(q)], rise),
      mid = curve([w, crot], rise),
      waistl = free([L["w" + q], lerp(lerp(L["w" + q], w, 0.5), [L["w" + q][0], w[1]], 0.15), w], n),
      hipl = spread([hi(q), crot], n);
    waistl[0] = side[0];
    waistl[n] = mid[0];
    hipl[0] = side[rise];
    hipl[n] = mid[rise];
    const up = fill(waistl, hipl, side, mid); // [i buiten→midden][j taille→kruis]
    const out = free([hi(q), L["ko" + q], L["ho" + q]], leg),
      inn = free([crot, L["ki" + q], L["hi" + q]], leg),
      hem = free([L["ho" + q], L["hi" + q]], n);
    out[0] = hipl[0];
    inn[0] = hipl[n];
    hem[0] = out[leg];
    hem[n] = inn[leg];
    return [up, fill(hipl, hem, out, inn)];
  };
  const ax = (L.wL[0] + L.wR[0]) / 2,
    B = new Builder(),
    y0 = (L.wL[1] + L.wR[1]) / 2,
    hold = [],
    F = {},
    up = {},
    dn = {};
  // gedragen moet de zoom recht hangen: onder het kruis zijn buitennaad en binnennaad dan even lang
  const rand = (len([L.hipL, L.koL, L.hoL]) + len([L.hipR, L.koR, L.hoR])) / 2,
    uit = o.inseam ? Math.min(Math.max(1, cut), (inseam * cut) / rand) : 1,
    kort = o.inseam ? (i) => uit + (cut - uit) * (i / n) : () => 1;
  const D = (A, C, q = () => 1) => {
    const one = (G, i1, j1, i2, j2) => {
      const p = at(G, i1, j1),
        r = at(G, i2, j2),
        x = p[0] - r[0],
        y = p[1] - r[1],
        k = q((i1 + i2) / 2);
      return i1 === i2 ? Math.hypot(x, y) * k : Math.hypot(x, y * k);
    };
    return (i1, j1, i2, j2) => ((one(A, i1, j1, i2, j2) + one(C, i1, j1, i2, j2)) / 2) * px;
  };
  for (const f of [1, -1]) {
    const l = half(-1, f > 0 ? wF : wB),
      r = half(1, f > 0 ? wF : wB);
    F[f] = { l, r, du: D(l[0], r[0]), dl: D(l[1], r[1], kort) };
  }
  const legLen = ((len([L.hipL, L.koL, L.hoL]) + len([L.hipR, L.koR, L.hoR])) / 2) * cut;
  for (const f of [1, -1])
    for (const s of [-1, 1]) {
      const G = F[f][s < 0 ? "l" : "r"],
        I = [],
        J = [],
        key = f + "," + s;
      for (let i = 0; i <= n; i++) {
        I.push([]);
        for (let j = 0; j <= rise; j++) {
          if (f < 0 && i === 0) {
            I[i].push(up["1," + s][0][j]);
            continue;
          }
          if (s > 0 && i === n) {
            I[i].push(up[f + ",-1"][n][j]);
            continue;
          }
          if (f < 0 && i === n && j === rise) {
            I[i].push(up["1," + s][n][rise]);
            continue;
          }
          const t = j / rise,
            y = wy + (crY - wy) * t + (i / n) ** 2 * (f > 0 ? -1 : 1) * (1 - t) * 1.2,
            w = F[f].du(0, j, n, j),
            [A, Bz, cz] = torsoAt(Math.max(80, y)),
            [ra, rb] = ring(w * 2)(Math.min(0.8, Bz / A)),
            th = ((1 - i / n) * Math.PI) / 2;
          const id = B.vert(s * Math.sin(th) * ra, y, cz + f * Math.cos(th) * rb * (i === n && j === rise ? 0 : 1));
          if (j === 0) hold.push({ i: id, y });
          I[i].push(id);
        }
      }
      up[key] = I;
      B.weave(I, F[f].du, m);
      B.panel("heup" + key, I, G[0], s * f, f, [["j", 0, 0, n]]);
      for (let i = 0; i <= n; i++) {
        J.push([]);
        for (let l = 0; l <= leg; l++) {
          if (l === 0) {
            J[i].push(I[i][rise]);
            continue;
          }
          if (f < 0 && (i === 0 || i === n)) {
            J[i].push(dn["1," + s][i][l]);
            continue;
          }
          const t = l / leg,
            y = crY - t * legLen,
            w = F[f].dl(0, l, n, l),
            r = w / Math.PI,
            th = (i / n) * Math.PI,
            cx = s * Math.max(r + 0.6, 9),
            id = B.vert(cx + s * Math.cos(th) * r, y, -0.6 + f * Math.sin(th) * r);
          J[i].push(id);
        }
      }
      dn[key] = J;
      B.weave(J, F[f].dl, m);
      B.panel("pijp" + key, J, G[1], s * f, f, [["j", leg, 0, n]]);
    }
  B.seams(m.bend * 0.6);
  for (const s of [-1, 1]) {
    const u = up["1," + s],
      q = dn["1," + s];
    B.seamPaths.push([...u[0], ...q[0].slice(1)], [...q[n]], up["-1," + s][n].slice());
  }
  const mid = (i, j, w) => [wy + ((crY - wy) * j) / rise, w];
  return B.done({
    deg: 24,
    girths: {
      torso: [...Array(rise + 1)].map((_, j) => mid(0, j, 2 * Math.min(F[1].du(0, j, n, j), F[-1].du(0, j, n, j)))).slice(0, -2),
      leg: [...Array(leg + 1)].map((_, l) => [crY - (l / leg) * legLen, F[1].dl(0, l, n, l)]).slice(2),
    },
    box: [L.hoL[0], L.wF[1] + (L.cr[1] - L.wF[1]) * 0.35, L.hoR[0], (L.hoL[1] + L.hoR[1]) / 2],
    hip: L.cr[1],
    kind: "trousers",
    px,
    ax,
    y0,
    hold,
  });
}

/** Rok: een koker die aan de taille hangt. */
export function skirt(L, inside, o = {}) {
  const waist = o.waist ?? 38,
    cell = o.cell ?? 1.8,
    m = o.stof ?? STOF.dun,
    px = waist / dist(L.wL, L.wR),
    R = Math.round(dist(L.wL, L.wR) * 0.08),
    free = (P, n) => snap(curve(P, n), inside, R);
  const hemW = dist(L.hL, L.hR) * px,
    N = 2 * Math.round((waist + hemW) / 2 / cell / 2),
    J = Math.max(8, Math.round((((dist(L.wL, L.hL) + dist(L.wR, L.hR)) / 2) * px) / cell));
  const left = free([L.hL, L.wL], J),
    right = free([L.hR, L.wR], J),
    hem = free([L.hL, L.hC, L.hR], N),
    front = curve([L.wL, L.wF, L.wR], N),
    mid = [(L.wL[0] + L.wR[0]) / 2, (L.wL[1] + L.wR[1]) / 2],
    back = curve([L.wL, [mid[0], Math.min(mid[1], L.wF[1])], L.wR], N);
  hem[0] = left[0];
  hem[N] = right[0];
  front[0] = back[0] = left[J];
  front[N] = back[N] = right[J];
  const ax = mid[0],
    y0 = mid[1],
    cm = (G) => mirror(G, ax).map((c) => c.map((p) => [(p[0] - ax) * px, (p[1] - y0) * px])),
    GF = fill(hem, front, left, right),
    GB = fill(hem, back, left, right),
    QF = cm(GF),
    QB = cm(GB),
    wy = o.waistY ?? 103,
    B = new Builder(),
    hold = [],
    F = [],
    K = [];
  for (const [G, Q, s] of [
    [F, QF, 1],
    [K, QB, -1],
  ])
    for (let i = 0; i <= N; i++) {
      G.push([]);
      for (let j = 0; j <= J; j++) {
        if (s < 0 && (i === 0 || i === N)) {
          G[i].push(F[i][j]);
          continue;
        }
        const W = Q[N][j][0] - Q[0][j][0],
          y = wy - Q[i][j][1],
          [A, Bz, cz] = torsoAt(y, true),
          [ra, rb] = ring(W * 1.06)(Math.min(0.85, Bz / A)),
          th = ((Q[i][j][0] - Q[0][j][0]) / W) * Math.PI,
          id = B.vert(-Math.cos(th) * ra, y, cz + s * Math.sin(th) * rb);
        if (j === J) hold.push({ i: id, y });
        G[i].push(id);
      }
    }
  B.weave(F, QF, m);
  B.weave(K, QB, m);
  B.panel("voor", F, GF, 1, 1, [
    ["j", 0, 0, N],
    ["j", J, 0, N],
  ]);
  B.panel("achter", K, GB, -1, -1, [
    ["j", 0, 0, N],
    ["j", J, 0, N],
  ]);
  B.seams(m.bend * 0.6);
  B.seamPaths.push(F[0].slice(), F[N].slice());
  return B.done({
    deg: 24,
    girths: { torso: QF[0].map((q, j) => [wy - (q[1] + QF[N][j][1]) / 2, QF[N][j][0] - q[0]]) },
    sides: [left, right],
    box: [Math.max(L.wL[0], L.hL[0]), Math.max(L.wL[1], L.wF[1]), Math.min(L.wR[0], L.hR[0]), Math.min(L.hL[1], L.hR[1])],
    kind: "skirt",
    px,
    ax,
    y0,
    hold,
  });
}
