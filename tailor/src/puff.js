// Schoenen, mutsen, tassen en alles zonder naaipatroon: de omtrek van de foto wordt bol geblazen, voor en achter.
// De hoogte volgt uit een membraan dat op de rand vastzit (Poisson); de wortel daarvan geeft een ronde rand.
export function puff(im, o = {}) {
  const { width: w, height: h, data: d } = im,
    n = o.cells ?? 84,
    st = Math.max(w, h) / n,
    nx = Math.ceil(w / st) + 2,
    ny = Math.ceil(h / st) + 2,
    X = (i) => (i - 1) * st + st / 2,
    V = new Float32Array(nx * ny);
  const al = (x, y) => {
      x = Math.round(x);
      y = Math.round(y);
      return x < 0 || y < 0 || x >= w || y >= h ? 0 : d[(y * w + x) * 4 + 3] / 255;
    },
    r = st * 0.33;
  for (let j = 1; j < ny - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      let s = 0;
      for (const a of [-r, 0, r]) for (const b of [-r, 0, r]) s += al(X(i) + a, X(j) + b);
      V[j * nx + i] = s / 9;
    }
  {
    const B = V.slice();
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        V[k] =
          (4 * B[k] + 2 * (B[k - 1] + B[k + 1] + B[k - nx] + B[k + nx]) + B[k - nx - 1] + B[k - nx + 1] + B[k + nx - 1] + B[k + nx + 1]) /
          16;
      }
  }
  // alleen losse snippers weg; schoenen mogen best twee stukken zijn
  const seen = new Int32Array(nx * ny),
    size = [0];
  for (let k = 0; k < V.length; k++)
    if (V[k] > 0.5 && !seen[k]) {
      const id = size.length,
        q = [k];
      seen[k] = id;
      let c = 0;
      while (q.length) {
        const v = q.pop();
        c++;
        for (const e of [v - 1, v + 1, v - nx, v + nx])
          if (V[e] > 0.5 && !seen[e]) {
            seen[e] = id;
            q.push(e);
          }
      }
      size.push(c);
    }
  const big = Math.max(...size);
  for (let k = 0; k < V.length; k++) if (V[k] > 0.5 && size[seen[k]] < big * 0.12) V[k] = 0;
  const U = new Float32Array(nx * ny);
  for (let it = 0; it < 260; it++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (V[k] > 0.5) {
          const v = (U[k - 1] + U[k + 1] + U[k - nx] + U[k + nx] + 1) / 4;
          U[k] += (v - U[k]) * 1.88;
        }
      }
  // per los stuk een eigen dikte: half zo dik als het smalste deel breed is
  const top = size.map(() => 0);
  for (let k = 0; k < U.length; k++) if (seen[k] && U[k] > top[seen[k]]) top[seen[k]] = U[k];
  const px = (o.cm ?? 26) / Math.max(w, h),
    fat = o.fat ?? 0.8,
    H = (k) => {
      const m = top[seen[k]] || 1;
      return Math.sqrt(Math.max(0, U[k]) / m) * Math.sqrt(m * 2) * st * px * fat;
    };
  // mutsen en petten zijn rond: elke rij wordt een ring, zo diep als hij breed is
  const side = [[], []];
  let ring = null;
  if (o.round) {
    const L = [],
      Q = [];
    for (let j = 0; j < ny; j++) {
      let a = -1,
        b = -1;
      for (let i = 0; i < nx; i++)
        if (V[j * nx + i] > 0.5) {
          if (a < 0) a = i;
          b = i;
        }
      L.push(a);
      Q.push(b);
    }
    const sm = (A) =>
        A.map((v, j) => {
          if (v < 0) return v;
          let s = 0,
            c = 0;
          for (let e = -3; e <= 3; e++)
            if (A[j + e] >= 0) {
              s += A[j + e];
              c++;
            }
          return s / c;
        }),
      l = sm(L),
      q = sm(Q);
    for (let j = 0; j < ny; j++)
      if (L[j] >= 0) {
        side[0].push([X(L[j]), X(j)]);
        side[1].push([X(Q[j]), X(j)]);
      }
    ring = (k) => {
      const i = k % nx,
        j = (k / nx) | 0,
        c = (l[j] + q[j]) / 2,
        r = (q[j] - l[j]) / 2 + 0.6;
      return Math.sqrt(Math.max(0.05, r * r - (i - c) ** 2)) * st * px * o.round;
    };
  }
  const D = ring || H,
    pos = [],
    uv = [],
    idx = [],
    back = [],
    node = new Map(),
    put = (x, y, z) => {
      pos.push((x - w / 2) * px, (h / 2 - y) * px, z);
      uv.push(x / w, 1 - y / h);
      return pos.length / 3 - 1;
    };
  const P = (i, j, s) => {
    const k = j * nx + i,
      key = k * 4 + (s > 0 ? 0 : 1);
    if (!node.has(key)) node.set(key, put(X(i), X(j), s * D(k)));
    return node.get(key);
  };
  const E = (i, j, a, b) => {
    const k = j * nx + i,
      q = b * nx + a,
      key = Math.min(k, q) * 4 + (k === q - 1 || q === k - 1 ? 2 : 3);
    if (!node.has(key)) {
      const t = (0.5 - V[k]) / (V[q] - V[k]);
      node.set(key, put(X(i) + (X(a) - X(i)) * t, X(j) + (X(b) - X(j)) * t, 0));
    }
    return node.get(key);
  };
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const c = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ],
        on = c.map(([a, b]) => V[b * nx + a] > 0.5),
        cnt = on.filter(Boolean).length;
      if (!cnt) continue;
      for (const s of [1, -1]) {
        const poly = [];
        for (let q = 0; q < 4; q++) {
          const a = c[q],
            b = c[(q + 1) % 4];
          if (on[q]) poly.push(P(a[0], a[1], s));
          if (on[q] !== on[(q + 1) % 4]) poly.push(E(a[0], a[1], b[0], b[1]));
        }
        for (let q = 1; q < poly.length - 1; q++) (s > 0 ? idx : back).push(poly[0], poly[s > 0 ? q + 1 : q], poly[s > 0 ? q : q + 1]);
      }
    }
  // schoenen van boven gefotografeerd: leg ze op de grond, met een vlakke zool
  if (o.floor)
    for (let i = 0; i < pos.length; i += 3) {
      const y = pos[i + 1],
        z = pos[i + 2];
      pos[i + 1] = z > 0 ? z * 1.35 : z * 0.22;
      pos[i + 2] = -y;
    }
  // twee losse schoenen: dan mogen ze ook ieder onder hun eigen been staan
  const pair = !!o.floor && size.filter((s) => s >= big * 0.5).length === 2;
  return {
    kind: "puff",
    pair,
    sides: o.round ? side : null,
    pos: Float32Array.from(pos),
    uv: Float32Array.from(uv),
    front: idx,
    back,
    px,
    size: [w * px, h * px],
  };
}
