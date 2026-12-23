// Schoenen van boven gefotografeerd: de foto ligt al goed, alleen de hoogte ontbreekt. Elke schoen krijgt een lage neus,
// een hogere hiel, steile zijkanten, een zool en een echte opening waar je voet in gaat.
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function shoes(im, o = {}) {
  const { width: w, height: h, data: d } = im,
    n = 150,
    st = Math.max(w, h) / n,
    nx = Math.ceil(w / st) + 2,
    ny = Math.ceil(h / st) + 2,
    X = (i) => (i - 0.5) * st,
    V = new Float32Array(nx * ny);
  for (let j = 1; j < ny - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      let s = 0,
        c = 0;
      for (const a of [-0.3, 0, 0.3])
        for (const b of [-0.3, 0, 0.3]) {
          const x = Math.round(X(i) + a * st),
            y = Math.round(X(j) + b * st);
          c++;
          if (x >= 0 && y >= 0 && x < w && y < h) s += d[(y * w + x) * 4 + 3] / 255;
        }
      V[j * nx + i] = s / c;
    }
  for (let r = 0; r < 2; r++) {
    const B = V.slice();
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        V[k] =
          (4 * B[k] + 2 * (B[k - 1] + B[k + 1] + B[k - nx] + B[k + nx]) + B[k - nx - 1] + B[k - nx + 1] + B[k + nx - 1] + B[k + nx + 1]) /
          16;
      }
  }
  // raken twee schoenen elkaar, dan knippen we op de smalste plek in het midden
  const label = () => {
    const L = new Int32Array(nx * ny),
      S = [null];
    for (let k = 0; k < V.length; k++)
      if (V[k] > 0.5 && !L[k]) {
        const id = S.length,
          q = [k];
        L[k] = id;
        for (let e = 0; e < q.length; e++)
          for (const g of [q[e] - 1, q[e] + 1, q[e] - nx, q[e] + nx])
            if (V[g] > 0.5 && !L[g]) {
              L[g] = id;
              q.push(g);
            }
        S.push(q);
      }
    return [L, S];
  };
  let [L, S] = label(),
    big = Math.max(0, ...S.slice(1).map((q) => q.length)),
    parts = S.slice(1).filter((q) => q.length > big * 0.3);
  if (parts.length === 1 && w > h * 0.55) {
    let bi = nx >> 1,
      bv = 1e9;
    for (let i = Math.round(nx * 0.38); i < nx * 0.62; i++) {
      let c = 0;
      for (let j = 0; j < ny; j++) if (V[j * nx + i] > 0.5) c++;
      if (c < bv) {
        bv = c;
        bi = i;
      }
    }
    for (let j = 0; j < ny; j++) V[j * nx + bi] = 0;
    [L, S] = label();
    big = Math.max(...S.slice(1).map((q) => q.length));
    parts = S.slice(1).filter((q) => q.length > big * 0.3);
  }
  if (!parts.length || parts.length > 2) return null;
  const long = (q) => {
    let mx = 0,
      my = 0;
    for (const k of q) {
      mx += k % nx;
      my += (k / nx) | 0;
    }
    mx /= q.length;
    my /= q.length;
    let xx = 0,
      yy = 0,
      xy = 0;
    for (const k of q) {
      const a = (k % nx) - mx,
        b = ((k / nx) | 0) - my;
      xx += a * a;
      yy += b * b;
      xy += a * b;
    }
    const t = Math.atan2(2 * xy, xx - yy) / 2;
    return [mx, my, Math.cos(t), Math.sin(t)];
  };
  const pos = [],
    uv = [],
    tint = [],
    front = [],
    back = [],
    shoe = [];
  let px = 0;
  const info = parts.map((q) => {
    const [mx, my, cx0, cy0] = long(q);
    let cx = cx0,
      cy = cy0;
    if (cy < 0) {
      cx = -cx;
      cy = -cy;
    }
    let a = 1e9,
      b = -1e9;
    for (const k of q) {
      const t = ((k % nx) - mx) * cx + (((k / nx) | 0) - my) * cy;
      a = Math.min(a, t);
      b = Math.max(b, t);
    }
    const W = new Float32Array(20);
    for (const k of q) W[Math.min(19, Math.floor(((((k % nx) - mx) * cx + (((k / nx) | 0) - my) * cy - a) / (b - a + 1e-6)) * 20))]++;
    let lo = 0,
      hi = 0;
    for (let i = 2; i < 9; i++) {
      lo += W[i];
      hi += W[19 - i];
    }
    return { q, mx, my, cx, cy, a, b, down: hi >= lo, sure: Math.abs(hi - lo) / (hi + lo) };
  });
  // alleen recht van boven klopt dit: schuin gefotografeerd zijn de vlekken scheef of te breed, dan liever de foto bol
  if ((info.length === 1 && w > h * 0.55) || info.some((I) => Math.abs(I.cy) < 0.86 || (I.b - I.a) ** 2 < I.q.length * 1.75)) return null;
  // de bal van de voet is breder dan de hiel; beide schoenen wijzen dezelfde kant op
  const down = info.reduce((s, i) => s + (i.down ? 1 : -1) * i.sure, 0) >= 0,
    len = Math.max(...info.map((i) => i.b - i.a)) * st;
  px = (o.cm ?? 29) / len;
  for (const I of info) {
    const { q, mx, my, cx, cy, a, b } = I,
      id = L[q[0]],
      D = new Float32Array(nx * ny).fill(1e6),
      inn = (k) => L[k] === id;
    for (let k = 0; k < D.length; k++) if (!inn(k)) D[k] = 0;
    for (let j = 1; j < ny; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        D[k] = Math.min(D[k], D[k - 1] + 1, D[k - nx] + 1, D[k - nx - 1] + 1.414, D[k - nx + 1] + 1.414);
      }
    for (let j = ny - 2; j >= 0; j--)
      for (let i = nx - 2; i > 0; i--) {
        const k = j * nx + i;
        D[k] = Math.min(D[k], D[k + 1] + 1, D[k + nx] + 1, D[k + nx + 1] + 1.414, D[k + nx - 1] + 1.414);
      }
    for (let r = 0; r < 3; r++) {
      const B = D.slice();
      for (const k of q) D[k] = (2 * B[k] + B[k - 1] + B[k + 1] + B[k - nx] + B[k + nx]) / 6;
    } // gladde randen
    const tall = (i, j) => {
      const u = (i - mx) * cx + (j - my) * cy,
        t0 = Math.max(0, Math.min(1, (u - a) / (b - a))),
        t = down ? 1 - t0 : t0;
      return [4.2 + 3.6 * ss(0.12, 0.52, t) + 1.1 * ss(0.6, 1, t), t];
    };
    let wide = 0;
    for (const k of q) wide = Math.max(wide, D[k]);
    const H = new Float32Array(nx * ny);
    for (const k of q) {
      const [top, t] = tall(k % nx, (k / nx) | 0),
        e = D[k] * st * px,
        r = D[k] / wide,
        low = 0.42 + 0.4 * ss(0.45, 0.65, t); // t: 0 = neus, 1 = hiel
      const side = low + (1 - low) * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, e / 1.5)) ** 2)),
        dome = 0.8 + 0.2 * Math.sqrt(Math.min(1, r)),
        hole = ss(0.5, 0.62, t) * ss(0.55, 1.25, e) * (1 - ss(0.93, 1.0, t) * 0.4);
      H[k] = Math.max(1.4, top * side * dome * (1 - hole) + 2.6 * hole);
    }
    for (let r = 0; r < 2; r++) {
      const B = H.slice();
      for (const k of q) {
        let s = B[k] * 2,
          c = 2;
        for (const e of [k - 1, k + 1, k - nx, k + nx])
          if (inn(e)) {
            s += B[e];
            c++;
          }
        H[k] = s / c;
      }
    }
    const node = new Map(),
      put = (x, y, z, u0 = x, v0 = y, dark = 1) => {
        tint.push(dark, dark, dark);
        pos.push((x - w / 2) * px, z, (y - h / 2) * px * (down ? 1 : -1));
        if (!down) pos[pos.length - 3] *= -1;
        const cl = (v, m) => Math.max(0.5, Math.min(m - 0.5, v));
        uv.push(cl(u0, w) / w, 1 - cl(v0, h) / h);
        shoe.push(info.indexOf(I));
        return pos.length / 3 - 1;
      };
    const P = (i, j, s) => {
      const k = j * nx + i,
        key = k * 16 + s;
      if (!node.has(key)) node.set(key, put(X(i), X(j), s ? H[k] : 0));
      return node.get(key);
    };
    const E = (i, j, c, e, s) => {
      const k = j * nx + i,
        m = e * nx + c,
        lo = Math.min(k, m),
        key = lo * 16 + (Math.abs(k - m) === 1 ? 4 : 8) + s;
      if (!node.has(key)) {
        const t = Math.max(0, Math.min(1, (0.5 - V[k]) / (V[m] - V[k] || 1)));
        let x = X(i) + (X(c) - X(i)) * t,
          y = X(j) + (X(e) - X(j)) * t;
        const [top, q0] = tall(i + (c - i) * t, j + (e - j) * t),
          z = top * 0.8 * (0.42 + 0.4 * ss(0.45, 0.65, q0)),
          m0 = inn(k) ? k : m,
          G = (p) => {
            let s0 = 0;
            for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) s0 += D[p + v * nx + u] || 0;
            return s0;
          };
        let gx = G(m0 + 1) - G(m0 - 1),
          gy = G(m0 + nx) - G(m0 - nx);
        const gl = 0.95 / px / (Math.hypot(gx, gy) || 1);
        gx *= gl;
        gy *= gl; // de zijkant spiegelt de rand van de foto, zo krijg je leer in plaats van strepen
        node.set(
          key,
          s === 1
            ? put(x, y, z)
            : s === 0
              ? put(x, y, 0, x + gx * 1.25, y + gy * 1.25, 0.4)
              : s === 2
                ? put(x, y, 1.25, x + gx * (1 - 1.25 / z), y + gy * (1 - 1.25 / z))
                : put(x, y, 1.25, x + gx, y + gy, 0.4),
        );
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
          on = c.map(([p, r]) => inn(r * nx + p)),
          cnt = on.filter(Boolean).length;
        if (!cnt) continue;
        for (const s of [1, 0]) {
          const poly = [],
            edge = [];
          for (let z = 0; z < 4; z++) {
            const p = c[z],
              r = c[(z + 1) % 4];
            if (on[z]) poly.push(P(p[0], p[1], s));
            if (on[z] !== on[(z + 1) % 4]) {
              const v = on[z] ? E(p[0], p[1], r[0], r[1], s) : E(r[0], r[1], p[0], p[1], s);
              poly.push(v);
              edge.push([v, ...[2, 3, 0].map((q) => (on[z] ? E(p[0], p[1], r[0], r[1], q) : E(r[0], r[1], p[0], p[1], q)))]);
            }
          }
          for (let z = 1; z < poly.length - 1; z++) (s ? front : back).push(poly[0], poly[s ? z + 1 : z], poly[s ? z : z + 1]);
          if (s && edge.length === 2) {
            const [[A, a2, a3, a0], [B, b2, b3, b0]] = edge;
            back.push(A, a2, b2, A, b2, B, a3, a0, b0, a3, b0, b3);
          }
        }
      }
  }
  // naast elkaar zetten, ook als ze op de foto schuin of los lagen
  const mid = parts.map(() => [0, 0, 0]);
  for (let i = 0; i < shoe.length; i++) {
    const m = mid[shoe[i]];
    m[0] += pos[i * 3];
    m[1] += pos[i * 3 + 2];
    m[2]++;
  }
  const box = [1e9, -1e9];
  mid.forEach((m) => {
    m[0] /= m[2];
    m[1] /= m[2];
  });
  if (parts.length === 2) {
    const lft = mid[0][0] < mid[1][0] ? 0 : 1;
    for (let i = 0; i < shoe.length; i++) {
      const s = shoe[i],
        m = mid[s],
        I = info[s];
      let x = pos[i * 3] - m[0],
        z = pos[i * 3 + 2] - m[1];
      let tx = I.cx,
        tz = I.cy;
      if (!down) ((tx = I.cx), (tz = I.cy));
      const want = (s === lft ? -1 : 1) * 0.1,
        ang = Math.atan2(tx, tz) - want,
        c = Math.cos(ang),
        g = Math.sin(ang);
      pos[i * 3] = c * x - g * z + (s === lft ? -7.2 : 7.2);
      pos[i * 3 + 2] = g * x + c * z;
    }
  }
  for (let i = 0; i < pos.length; i += 3) {
    box[0] = Math.min(box[0], pos[i + 2]);
    box[1] = Math.max(box[1], pos[i + 2]);
  }
  return {
    kind: "puff",
    pair: parts.length === 2,
    stand: true,
    sides: null,
    pos: Float32Array.from(pos),
    uv: Float32Array.from(uv),
    tint: Float32Array.from(tint),
    front,
    back,
    px,
    size: [w * px, h * px],
  };
}
