// Eén klein netwerk (zie ml/): zoekt hals, schouders, oksels, boorden en zoom, en ziet waar licht en schaduw vallen.
// Draait gewoon in JavaScript.
const bytes = (b) => {
  const s = atob(b),
    o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
};
/** W: { names, conv: [[in, uit, k, stap, groepen, relu]], q: gewichten in 8 bits, f: schaal per kanaal en verschuiving } */
export function load(W) {
  const q = new Int8Array(bytes(W.q).buffer),
    f = new Float32Array(bytes(W.f).buffer);
  let a = 0,
    b = 0;
  return {
    names: W.names,
    conv: W.conv.map(([i, o, k, s, g, act]) => {
      const n = (i / g) * o * k * k,
        per = n / o,
        w = new Float32Array(n),
        bias = f.slice(b + o, b + 2 * o);
      for (let c = 0; c < o; c++) for (let j = 0; j < per; j++) w[c * per + j] = q[a + c * per + j] * f[b + c];
      a += n;
      b += 2 * o;
      return { i, o, k, s, g, act, w, bias };
    }),
  };
}
export function conv(x, L) {
  const { i: ci, o: co, k, s, g, w, bias } = L,
    n = x.n,
    m = Math.ceil(n / s),
    X = x.d,
    y = new Float32Array(co * m * m),
    N = n * n;
  if (k === 1)
    for (let o = 0; o < co; o++) {
      const y0 = o * N,
        r = o * ci;
      y.fill(bias[o], y0, y0 + N);
      let i = 0;
      for (; i + 3 < ci; i += 4) {
        const a = w[r + i],
          b = w[r + i + 1],
          c = w[r + i + 2],
          d = w[r + i + 3],
          p = i * N,
          q = p + N,
          t = q + N,
          u = t + N;
        for (let j = 0; j < N; j++) y[y0 + j] += a * X[p + j] + b * X[q + j] + c * X[t + j] + d * X[u + j];
      }
      for (; i < ci; i++) {
        const a = w[r + i],
          p = i * N;
        for (let j = 0; j < N; j++) y[y0 + j] += a * X[p + j];
      }
    }
  else if (k === 3) {
    // 3 x 3: de invoer krijgt een rand van nullen, dan kunnen alle negen gewichten in één keer
    const per = ci / g,
      og = co / g,
      e = n + 2,
      E = e * e,
      P = new Float32Array(ci * E);
    for (let c = 0; c < ci; c++) for (let r = 0; r < n; r++) P.set(X.subarray(c * N + r * n, c * N + r * n + n), c * E + (r + 1) * e + 1);
    for (let o = 0; o < co; o++) {
      const y0 = o * m * m,
        from = Math.floor(o / og) * per;
      y.fill(bias[o], y0, y0 + m * m);
      for (let c = 0; c < per; c++) {
        const q = (o * per + c) * 9,
          a0 = w[q],
          a1 = w[q + 1],
          a2 = w[q + 2],
          b0 = w[q + 3],
          b1 = w[q + 4],
          b2 = w[q + 5],
          c0 = w[q + 6],
          c1 = w[q + 7],
          c2 = w[q + 8];
        for (let r = 0; r < m; r++) {
          let u = (from + c) * E + r * s * e,
            v = u + e,
            t = v + e;
          for (let i = y0 + r * m, end = i + m; i < end; i++, u += s, v += s, t += s)
            y[i] +=
              a0 * P[u] +
              a1 * P[u + 1] +
              a2 * P[u + 2] +
              b0 * P[v] +
              b1 * P[v + 1] +
              b2 * P[v + 2] +
              c0 * P[t] +
              c1 * P[t + 1] +
              c2 * P[t + 2];
        }
      }
    }
  } else {
    const pad = k >> 1,
      per = ci / g,
      og = co / g;
    for (let o = 0; o < co; o++) {
      const y0 = o * m * m,
        from = Math.floor(o / og) * per;
      y.fill(bias[o], y0, y0 + m * m);
      for (let c = 0; c < per; c++) {
        const base = (from + c) * N,
          ker = (o * per + c) * k * k;
        for (let ky = 0; ky < k; ky++)
          for (let kx = 0; kx < k; kx++) {
            const v = w[ker + ky * k + kx],
              dy = ky - pad,
              dx = kx - pad,
              x0 = Math.max(0, Math.ceil(-dx / s)),
              x1 = Math.min(m, Math.floor((n - 1 - dx) / s) + 1);
            for (let yy = 0; yy < m; yy++) {
              const sy = yy * s + dy;
              if (sy < 0 || sy >= n) continue;
              const src = base + sy * n + dx,
                dst = y0 + yy * m;
              for (let xx = x0; xx < x1; xx++) y[dst + xx] += v * X[src + xx * s];
            }
          }
      }
    }
  }
  if (L.act) for (let i = 0; i < y.length; i++) if (y[i] < 0) y[i] = 0;
  return { d: y, c: co, n: m };
}
const add = (a, b) => {
  for (let i = 0; i < a.d.length; i++) a.d[i] += b.d[i];
  return a;
};
const relu = (x) => {
  const d = x.d;
  for (let i = 0; i < d.length; i++) if (d[i] < 0) d[i] = 0;
  return x;
};
const up = (x) => {
  const n = x.n,
    m = n * 2,
    d = new Float32Array(x.c * m * m);
  for (let c = 0; c < x.c; c++)
    for (let y = 0; y < m; y++) for (let xx = 0; xx < m; xx++) d[(c * m + y) * m + xx] = x.d[(c * n + (y >> 1)) * n + (xx >> 1)];
  return { d, c: x.c, n: m };
};
/** x: Float32Array 4 x 128 x 128. Geeft per punt { x, y, p } in 0..1, en de soort. */
export function run(net, x) {
  let k = 0;
  const C = (v) => conv(v, net.conv[k++]),
    B = (v) => relu(add(C(C(v)), v)),
    dense = (v) => {
      const L = net.conv[k++],
        o = new Float32Array(L.o);
      for (let i = 0; i < L.o; i++) {
        let s = L.bias[i];
        for (let j = 0; j < L.i; j++) s += L.w[i * L.i + j] * v[j];
        o[i] = s;
      }
      return o;
    };
  const [n1, n2, n3, n4] = net.depth ?? [1, 2, 2, 2],
    many = (v, n) => {
      for (let i = 0; i < n; i++) v = B(v);
      return v;
    };
  const a = many(C({ d: x, c: 4, n: 128 }), n1),
    b = many(C(a), n2),
    c = many(C(b), n3),
    e = many(C(c), n4),
    N = e.n * e.n,
    g = new Float32Array(e.c);
  for (let i = 0; i < e.c; i++) {
    let s = 0;
    for (let j = 0; j < N; j++) s += e.d[i * N + j];
    g[i] = s / N;
  }
  const gl = dense(g),
    kind = dense(g);
  for (let i = 0; i < e.c; i++) {
    const v = Math.max(0, gl[i]);
    for (let j = 0; j < N; j++) e.d[i * N + j] += v;
  }
  let y = B(add(up(C(e)), c));
  y = up(C(y));
  y = B(add(y, C(b)));
  y = up(C(y));
  y = B(add(y, C(a)));
  const h = C(y),
    M = h.n,
    pts = {};
  net.names.forEach((name, i) => {
    const o = i * M * M;
    let t = -1e9,
      at = 0;
    for (let j = 0; j < M * M; j++)
      if (h.d[o + j] > t) {
        t = h.d[o + j];
        at = j;
      }
    let all = 0;
    for (let j = 0; j < M * M; j++) all += Math.exp(h.d[o + j] - t);
    const ix = at % M,
      iy = (at / M) | 0;
    let s = 0,
      sx = 0,
      sy = 0;
    for (let yy = Math.max(0, iy - 3); yy <= Math.min(M - 1, iy + 3); yy++)
      for (let xx = Math.max(0, ix - 3); xx <= Math.min(M - 1, ix + 3); xx++) {
        const p = Math.exp(h.d[o + yy * M + xx] - t);
        s += p;
        sx += p * xx;
        sy += p * yy;
      }
    pts[name] = { x: (sx / s + 0.5) / M, y: (sy / s + 0.5) / M, p: s / all };
  });
  // de laatste vier kanalen samen: licht en schaduw op 128 x 128, als logaritme
  const shade = new Float32Array(128 * 128),
    z = net.names.length;
  for (let q = 0; q < 4; q++)
    for (let y2 = 0; y2 < M; y2++)
      for (let x2 = 0; x2 < M; x2++) shade[(y2 * 2 + (q >> 1)) * 128 + x2 * 2 + (q & 1)] = h.d[((z + q) * M + y2) * M + x2];
  return { pts, kind, shade };
}
/** Beeld met doorzichtige achtergrond → invoer van 128 x 128 rond het kledingstuk, en hoe je terugrekent. */
export function prepare(im) {
  const { width: w, height: h, data: d } = im;
  let x0 = w,
    y0 = h,
    x1 = 0,
    y1 = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 127) {
        if (x < x0) x0 = x;
        if (x + 1 > x1) x1 = x + 1;
        if (y < y0) y0 = y;
        if (y + 1 > y1) y1 = y + 1;
      }
  const side = Math.max(x1 - x0, y1 - y0) * 1.07,
    ox = (x0 + x1) / 2 - side / 2,
    oy = (y0 + y1) / 2 - side / 2,
    s = side / 128,
    q = Math.max(1, Math.round(s * 1.2)),
    out = new Float32Array(4 * 128 * 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let v = 0; v < q; v++)
        for (let u = 0; u < q; u++) {
          const X = Math.floor(ox + (x + (u + 0.5) / q) * s),
            Y = Math.floor(oy + (y + (v + 0.5) / q) * s);
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const i = (Y * w + X) * 4,
            al = d[i + 3];
          r += d[i] * al;
          g += d[i + 1] * al;
          b += d[i + 2] * al;
          a += al;
        }
      const A = a / (q * q * 255),
        i = y * 128 + x;
      if (A > 0.3) {
        out[i] = r / a / 255 - 0.5;
        out[i + 16384] = g / a / 255 - 0.5;
        out[i + 32768] = b / a / 255 - 0.5;
      }
      out[i + 49152] = A;
    }
  return { x: out, box: [ox, oy, side], back: (p) => [ox + p.x * side, oy + p.y * side] };
}
