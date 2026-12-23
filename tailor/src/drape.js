// Fijner weven: elk vakje stof wordt vier vakjes. De grove stof vindt snel zijn plek om het lichaam, de fijne legt daarna de plooien.
import { Builder } from "./pattern.js";

/** Zelfde kledingstuk, twee keer zo fijn. Punt [2i][2j] van elk paneel is punt [i][j] van het grove stuk. */
export function refine(c, bend = 1) {
  const B = new Builder(),
    mids = new Map(),
    n = c.pos.length / 3,
    held = new Map((c.hold || []).map((h) => [h.i, h.y]));
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646 - 0.5;
  for (let i = 0; i < n; i++) B.vert(c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2], c.group[i]);
  const key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a),
    mid = (a, b, make = true) => {
      if (a === b) return a;
      const k = key(a, b);
      if (!mids.has(k)) {
        if (!make) return null;
        const p = B.p,
          q = [0, 1, 2].map((e) => (p[a * 3 + e] + p[b * 3 + e]) / 2 + rnd() * 0.12);
        mids.set(k, B.vert(...q, c.group[a] && c.group[b] ? 1 : 0));
      }
      return mids.get(k);
    },
    heart = (a, b, d, e, make) => {
      // midden van een vakje: hetzelfde punt, hoe het vakje ook gedraaid ligt
      const flip = Math.min(b, e) < Math.min(a, d);
      return flip ? mid(b, e, make) : mid(a, d, make);
    },
    grid = (I, make = true) => {
      const a = I.length - 1,
        b = I[0].length - 1,
        G = [...Array(a * 2 + 1)].map(() => Array(b * 2 + 1));
      for (let i = 0; i <= a; i++)
        for (let j = 0; j <= b; j++) {
          const v = I[i][j];
          G[i * 2][j * 2] = v;
          if (i < a) G[i * 2 + 1][j * 2] = mid(v, I[i + 1][j], make) ?? v;
          if (j < b) G[i * 2][j * 2 + 1] = mid(v, I[i][j + 1], make) ?? v;
          if (i < a && j < b) G[i * 2 + 1][j * 2 + 1] = heart(v, I[i + 1][j], I[i + 1][j + 1], I[i][j + 1], make) ?? v;
        }
      return G;
    },
    half = (d) => (i, j, k, l) => d(i / 2, j / 2, k / 2, l / 2);
  let soft = 0;
  for (const { ids, d, m } of c.woven) {
    B.weave(grid(ids), half(d), { ...m, bend: m.bend * bend });
    soft = m.bend * bend;
  }
  B.woven = [];
  for (const P of c.panels) {
    const a = P.uv.length - 1,
      b = P.uv[0].length - 1,
      uv = [...Array(a * 2 + 1)].map((_, i) =>
        [...Array(b * 2 + 1)].map((_, j) => {
          const i0 = i >> 1,
            j0 = j >> 1,
            i1 = (i + 1) >> 1,
            j1 = (j + 1) >> 1,
            U = P.uv;
          return [0, 1].map((e) => (U[i0][j0][e] + U[i1][j0][e] + U[i0][j1][e] + U[i1][j1][e]) / 4);
        }),
      );
    B.panel(
      P.name,
      grid(P.ids),
      uv,
      P.o,
      P.face,
      P.open?.map(([ax, at, from, to]) => [ax, at * 2, from * 2, to * 2]),
    );
  }
  B.seams(soft * 0.6);
  const line = (L) =>
      L.flatMap((v, i) => {
        const q = i < L.length - 1 ? mid(v, L[i + 1], false) : null;
        return q == null ? [v] : [v, q];
      }),
    hold = [...held].map(([i, y]) => ({ i, y }));
  for (const [k, v] of mids) {
    const a = held.get(Math.floor(k / 65536)),
      b = held.get(k % 65536);
    if (a !== undefined && b !== undefined) hold.push({ i: v, y: (a + b) / 2 });
  }
  const { pos, a, b, rest, soft: _s, group, panels, seams, woven, tie, neck, cuffs, ...same } = c;
  B.seamPaths = seams.map(line);
  return B.done({
    ...same,
    hold: hold.length ? hold : undefined,
    tie: tie?.flatMap(([p, q, w], i) => {
      const N = tie[i + 1];
      return N
        ? [
            [p, q, w],
            [mid(p, N[0], false) ?? p, mid(q, N[1], false) ?? q, (w + N[2]) / 2],
          ]
        : [[p, q, w]];
    }),
    neck: neck && { TF: grid(neck.TF, false), TB: grid(neck.TB, false), In: neck.In * 2, N: neck.N * 2, M: neck.M * 2 },
    cuffs: cuffs && { at: cuffs.at, rows: cuffs.rows.map(([s, L, d]) => [s, line(L), d]) },
    coarse: n,
  });
}

/** Kreukels die fijner zijn dan stof echt kan vouwen gladstrijken, zonder dat het stuk krimpt (Taubin). */
export function iron(c, rounds = 2) {
  const { pos, panels } = c,
    n = pos.length / 3,
    A = [],
    B = [],
    seen = new Set(),
    edge = new Uint8Array(n),
    add = (a, b) => {
      const k = a < b ? a * 65536 + b : b * 65536 + a;
      if (a === b || seen.has(k)) return;
      seen.add(k);
      A.push(a);
      B.push(b);
    };
  for (const { ids: I, open } of panels) {
    for (const [ax, at, from, to] of open || []) for (let q = from; q <= to; q++) edge[ax === "j" ? I[q][at] : I[at][q]] = 1;
    for (let i = 0; i < I.length; i++)
      for (let j = 0; j < I[0].length; j++) {
        if (i + 1 < I.length) add(I[i][j], I[i + 1][j]);
        if (j + 1 < I[0].length) add(I[i][j], I[i][j + 1]);
      }
  }
  const S = new Float32Array(n * 3),
    K = new Float32Array(n);
  for (let r = 0; r < rounds * 2; r++) {
    S.fill(0);
    K.fill(0);
    for (let i = 0; i < A.length; i++) {
      const a = A[i],
        b = B[i],
        // een zoom blijft een zoom: randpunten kijken alleen naar hun buren op de rand
        p = !edge[a] || edge[b],
        q = !edge[b] || edge[a];
      for (let e = 0; e < 3; e++) {
        if (p) S[a * 3 + e] += pos[b * 3 + e];
        if (q) S[b * 3 + e] += pos[a * 3 + e];
      }
      if (p) K[a]++;
      if (q) K[b]++;
    }
    const w = r % 2 ? -0.52 : 0.5;
    for (let i = 0; i < n; i++) if (K[i] > 1) for (let e = 0; e < 3; e++) pos[i * 3 + e] += (S[i * 3 + e] / K[i] - pos[i * 3 + e]) * w;
  }
}

/**
 * Welke punten van een onderlaag zie je nooit meer? De mouw en de oksel onder een jas: die tekenen we niet, dan kan er ook niets
 * doorheen prikken. Vlak bij de randen van de jas (hals, sluiting, boord) blijft alles staan.
 */
export function covered(inner, outer, far = 6, edge = 7) {
  const n = inner.pos.length / 3,
    P = inner.pos,
    Q = outer.pos,
    size = 8,
    key = (x, y, z) => ((x + 512) << 20) | ((y + 512) << 10) | (z + 512),
    c = (v) => Math.floor(v / size),
    hash = (pos, ids) => {
      const H = new Map();
      for (const i of ids) {
        const k = key(c(pos[i * 3]), c(pos[i * 3 + 1]), c(pos[i * 3 + 2]));
        if (!H.has(k)) H.set(k, []);
        H.get(k).push(i);
      }
      return H;
    },
    near = (H, pos, x, y, z, r) => {
      for (let a = -1; a < 2; a++)
        for (let b = -1; b < 2; b++)
          for (let e = -1; e < 2; e++)
            for (const j of H.get(key(c(x) + a, c(y) + b, c(z) + e)) || [])
              if ((pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2 < r * r) return true;
      return false;
    },
    rim = new Set();
  for (const { ids: I, open } of outer.panels)
    for (const [ax, at, from, to] of open || []) for (let q = from; q <= to; q++) rim.add(ax === "j" ? I[q][at] : I[at][q]);
  const all = hash(Q, [...Array(Q.length / 3).keys()]),
    open = hash(Q, rim),
    arm = hash(
      P,
      [...Array(n).keys()].filter((i) => inner.group[i]),
    ),
    out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    if ((inner.group[i] || near(arm, P, x, y, z, 7)) && near(all, Q, x, y, z, far) && !near(open, Q, x, y, z, edge)) out[i] = 1;
  }
  return out;
}
