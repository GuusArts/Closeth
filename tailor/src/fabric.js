// Stof uit de foto: nette randen, een achterkant zonder opdruk of knopen, en de binnenkant.
/** Vult alles buiten de uitsnede met de dichtstbijzijnde stofkleur, zodat er nooit achtergrond in een naad komt. */
export function bleed(im, erode = Math.round(im.width * 0.01) + 1) {
  const { width: w, height: h, data: d } = im,
    n = w * h;
  let A = new Uint8Array(n);
  for (let i = 0; i < n; i++) A[i] = d[i * 4 + 3] > 200 ? 1 : 0;
  for (let e = 0; e < erode; e++) {
    const B = A.slice();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (A[i] && (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !A[i - 1] || !A[i + 1] || !A[i - w] || !A[i + w])) B[i] = 0;
      }
    A = B;
  }
  const lev = [{ w, h, c: new Float32Array(n * 4) }];
  for (let i = 0; i < n; i++)
    if (A[i]) {
      for (let k = 0; k < 3; k++) lev[0].c[i * 4 + k] = d[i * 4 + k];
      lev[0].c[i * 4 + 3] = 1;
    }
  while (lev[lev.length - 1].w > 1 || lev[lev.length - 1].h > 1) {
    const p = lev[lev.length - 1],
      W = Math.max(1, (p.w + 1) >> 1),
      H = Math.max(1, (p.h + 1) >> 1),
      c = new Float32Array(W * H * 4);
    for (let y = 0; y < p.h; y++)
      for (let x = 0; x < p.w; x++) {
        const i = (y * p.w + x) * 4,
          j = ((y >> 1) * W + (x >> 1)) * 4,
          a = p.c[i + 3];
        for (let k = 0; k < 3; k++) c[j + k] += p.c[i + k] * a;
        c[j + 3] += a;
      }
    for (let j = 0; j < c.length; j += 4)
      if (c[j + 3]) {
        for (let k = 0; k < 3; k++) c[j + k] /= c[j + 3];
        c[j + 3] = Math.min(1, c[j + 3]);
      }
    lev.push({ w: W, h: H, c });
  }
  for (let l = lev.length - 2; l >= 0; l--) {
    const p = lev[l],
      q = lev[l + 1];
    for (let y = 0; y < p.h; y++)
      for (let x = 0; x < p.w; x++) {
        const i = (y * p.w + x) * 4;
        if (p.c[i + 3] >= 1) continue;
        const X = Math.max(0, Math.min(q.w - 1.001, x / 2 - 0.25)),
          Y = Math.max(0, Math.min(q.h - 1.001, y / 2 - 0.25)),
          x0 = X | 0,
          y0 = Y | 0,
          fx = X - x0,
          fy = Y - y0,
          x1 = Math.min(q.w - 1, x0 + 1),
          y1 = Math.min(q.h - 1, y0 + 1),
          a = p.c[i + 3];
        for (let k = 0; k < 3; k++) {
          const v =
            (q.c[(y0 * q.w + x0) * 4 + k] * (1 - fx) + q.c[(y0 * q.w + x1) * 4 + k] * fx) * (1 - fy) +
            (q.c[(y1 * q.w + x0) * 4 + k] * (1 - fx) + q.c[(y1 * q.w + x1) * 4 + k] * fx) * fy;
          p.c[i + k] = p.c[i + k] * a + v * (1 - a);
        }
        p.c[i + 3] = 1;
      }
  }
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) out[i * 4 + k] = lev[0].c[i * 4 + k];
    out[i * 4 + 3] = 255;
  }
  return { width: w, height: h, data: out, solid: A };
}
/** Haalt de schaduw uit de foto die het netwerk herkende: de plooien komen straks uit de 3D-vorm, niet uit de print. */
export function unshade(im, shade, [ox, oy, side], amount = 0.85) {
  const { width: w, height: h, data: d } = im,
    k = 128 / side;
  let B = shade;
  for (let r = 0; r < 2; r++) {
    const A = B;
    B = new Float32Array(A.length);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        let s = 0,
          n = 0;
        for (let v = -1; v <= 1; v++)
          for (let u = -1; u <= 1; u++) {
            const X = x + u,
              Y = y + v;
            if (X >= 0 && Y >= 0 && X < 128 && Y < 128) {
              const q = (u ? 1 : 2) * (v ? 1 : 2);
              s += A[Y * 128 + X] * q;
              n += q;
            }
          }
        B[y * 128 + x] = s / n;
      }
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const X = Math.max(0, Math.min(126.99, (x + 0.5 - ox) * k - 0.5)),
        Y = Math.max(0, Math.min(126.99, (y + 0.5 - oy) * k - 0.5)),
        a = X | 0,
        b = Y | 0,
        u = X - a,
        v = Y - b,
        s = (B[b * 128 + a] * (1 - u) + B[b * 128 + a + 1] * u) * (1 - v) + (B[b * 128 + 128 + a] * (1 - u) + B[b * 128 + 129 + a] * u) * v,
        g = Math.exp((-Math.max(-0.7, Math.min(0.45, s)) * amount) / 1.0),
        i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, d[i + c] * g);
    }
  return im;
}
/**
 * Effen stof heeft één kleur: lichte en donkere vlekken op de foto zijn licht, vouwen en glans van dat ene moment.
 * Die gaan eruit, anders lijkt katoen op satijn en vallen er twee soorten plooien door elkaar. Draden, stiksel en opdruk blijven.
 */
export function calm(im, box, amount = 0.85) {
  const { width: w, height: h, data: d, solid: A } = im,
    [x0, y0, x1, y1] = box.map(Math.round),
    all = [[], [], []];
  for (let y = Math.max(0, y0); y < Math.min(h, y1); y += 4)
    for (let x = Math.max(0, x0); x < Math.min(w, x1); x += 4)
      if (A[y * w + x]) for (let k = 0; k < 3; k++) all[k].push(d[(y * w + x) * 4 + k]);
  if (all[0].length < 50) return im;
  const M = all.map(med),
    lum = (r, g, b) => r * 0.3 + g * 0.59 + b * 0.11 + 6,
    m = lum(...M),
    f = Math.max(2, Math.round(w * 0.006)),
    W = Math.ceil(w / f),
    H = Math.ceil(h / f);
  let S = [0, 1, 2].map(() => new Float32Array(W * H));
  const N = new Float32Array(W * H);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = ((y / f) | 0) * W + ((x / f) | 0);
      N[j]++;
      for (let k = 0; k < 3; k++) S[k][j] += d[(y * w + x) * 4 + k];
    }
  S = S.map((a) => {
    a = a.map((v, i) => v / N[i]);
    for (let r = 0; r < 2; r++)
      for (const [ax, step] of [
        [1, W],
        [W, 1],
      ]) {
        const b = a.slice(),
          n = ax === 1 ? W : H;
        for (let q = 0; q < (ax === 1 ? H : W); q++)
          for (let i = 0; i < n; i++) {
            const j = q * step + i * ax;
            a[j] = (b[i ? j - ax : j] + 2 * b[j] + b[i < n - 1 ? j + ax : j]) / 4;
          }
      }
    return a;
  });
  // per vakje: hoeveel moet elke kleur omhoog of omlaag? Een andere kleur (opdruk, rits, bies) blijft zoals hij is
  const G = [0, 1, 2].map(() => new Float32Array(W * H)),
    odd = new Uint8Array(W * H), // 1: andere kleur, 2: al bekeken, 3: restje achtergrond
    full = (j) => A[Math.min(h - 1, ((j / W) | 0) * f + (f >> 1)) * w + Math.min(w - 1, (j % W) * f + (f >> 1))];
  let big = 0;
  for (let j = 0; j < W * H; j++) {
    const c = S.map((a) => a[j]),
      l = lum(...c);
    big += full(j);
    if (Math.hypot(...c.map((v, k) => (v + 4) / l - (M[k] + 4) / m)) > 0.3 + 9 / l) odd[j] = 1;
  }
  // een klein vlekje in een andere kleur aan de rand is achtergrond die bij het uitknippen bleef zitten
  for (let j = 0; j < W * H; j++) {
    if (odd[j] !== 1) continue;
    const L = [j];
    let rim = false,
      n = 0;
    odd[j] = 2;
    for (let q = 0; q < L.length; q++) {
      const i = L[q],
        x = i % W;
      n += full(i);
      if (!full(i)) rim = true;
      for (const k of [x ? i - 1 : i, x < W - 1 ? i + 1 : i, i - W, i + W]) if (odd[k] === 1) ((odd[k] = 2), L.push(k));
    }
    if (rim && n < big * 0.006) for (const i of L) odd[i] = 3;
  }
  for (let j = 0; j < W * H; j++) {
    const c = S.map((a) => a[j]),
      l = lum(...c),
      q = l / m,
      off = Math.hypot(...c.map((v, k) => (v + 4) / l - (M[k] + 4) / m)),
      e = Math.abs(Math.log(q)),
      // hoe donkerder de stof, hoe minder de tint zegt
      t = Math.exp(-((off / (0.16 + 9 / l)) ** 2)) * (1 - ss(0.7, 1.15, e)) * amount;
    const x = j % W,
      stain = odd[j] === 3 || (x && odd[j - 1] === 3) || (x < W - 1 && odd[j + 1] === 3) || odd[j - W] === 3 || odd[j + W] === 3;
    for (let k = 0; k < 3; k++) G[k][j] = 1 + (Math.min(2.6, (M[k] + 6) / (c[k] + 6)) - 1) * (stain ? 1 : t);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const X = Math.max(0, Math.min(W - 1.001, (x + 0.5) / f - 0.5)),
        Y = Math.max(0, Math.min(H - 1.001, (y + 0.5) / f - 0.5)),
        a = X | 0,
        b = Y | 0,
        u = X - a,
        v = Y - b,
        j = b * W + a,
        i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) {
        const g = G[k];
        d[i + k] = Math.min(255, d[i + k] * ((g[j] * (1 - u) + g[j + 1] * u) * (1 - v) + (g[j + W] * (1 - u) + g[j + W + 1] * u) * v));
      }
    }
  return im;
}
const med = (a) => {
    a.sort((x, y) => x - y);
    return a.length ? a[a.length >> 1] : 0;
  },
  rng = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) | 0) >>> 0) / 4294967296;
const smooth = (a, r) =>
  a.map((_, i) => {
    const s = [0, 0, 0];
    let w = 0;
    for (let k = -r; k <= r; k++) {
      const q = a[i + k];
      if (q) {
        s[0] += q[0];
        s[1] += q[1];
        s[2] += q[2];
        w++;
      }
    }
    return s.map((v) => v / w);
  });
/** Naait een groter vlak uit lapjes van de foto (image quilting). lock: "rows" houdt elke streep op zijn eigen hoogte, "cols" op zijn eigen plek. */
function quilt(im, src, w, h, b, lock) {
  const { width: W, height: H, data: d, solid: A } = im,
    [x0, y0, x1, y1] = src,
    ov = Math.max(3, Math.round(b / 3)),
    st = b - ov,
    out = new Uint8ClampedArray(w * h * 4),
    R = rng(7),
    ok = (x, y) =>
      x >= 0 &&
      y >= 0 &&
      x + b <= W &&
      y + b <= H &&
      A[y * W + x] &&
      A[y * W + x + b - 1] &&
      A[(y + b - 1) * W + x] &&
      A[(y + b - 1) * W + x + b - 1];
  const pick = (n, fx, fy) => {
      const c = [];
      for (let k = 0; k < n * 5 && c.length < n; k++) {
        const x = Math.floor(fx()),
          y = Math.floor(fy());
        if (ok(x, y)) c.push([x, y]);
      }
      return c;
    },
    X_ = () => x0 + R() * (x1 - x0 - b),
    Y_ = () => y0 + R() * (y1 - y0 - b),
    free = pick(200, X_, Y_);
  if (!free.length) return null;
  for (let Y = 0; Y < h; Y += st)
    for (let X = 0; X < w; X += st) {
      let best = null,
        bs = Infinity,
        cand = free;
      const bw = Math.min(b, w - X),
        bh = Math.min(b, h - Y);
      if (lock) {
        const c = lock === "rows" ? pick(60, X_, () => Y + R() * 7 - 3) : pick(60, () => X + R() * 7 - 3, Y_);
        if (c.length > 3) cand = c;
      }
      const cost = (i, j) => (out[i + 3] ? (out[i] - d[j]) ** 2 + (out[i + 1] - d[j + 1]) ** 2 + (out[i + 2] - d[j + 2]) ** 2 : 0);
      for (const c of cand) {
        let s = 0;
        if (Y)
          for (let y = 0; y < ov && y < bh; y += 2)
            for (let x = 0; x < bw; x += 2) s += cost(((Y + y) * w + X + x) * 4, ((c[1] + y) * W + c[0] + x) * 4);
        if (X)
          for (let y = 0; y < bh; y += 2)
            for (let x = 0; x < ov && x < bw; x += 2) s += cost(((Y + y) * w + X + x) * 4, ((c[1] + y) * W + c[0] + x) * 4);
        if (s < bs) {
          bs = s;
          best = c;
        }
      }
      for (let y = 0; y < bh; y++)
        for (let x = 0; x < bw; x++) {
          const i = ((Y + y) * w + X + x) * 4,
            j = ((best[1] + y) * W + best[0] + x) * 4;
          let t = 1;
          if (X && x < ov) t = Math.min(t, (x + 0.5) / ov);
          if (Y && y < ov) t = Math.min(t, (y + 0.5) / ov);
          if (!out[i + 3]) t = 1;
          t = t * t * (3 - 2 * t);
          for (let k = 0; k < 3; k++) out[i + k] = out[i + k] * (1 - t) + d[j + k] * t;
          out[i + 3] = 255;
        }
    }
  return out;
}
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Bij de zijnaad vloeit voor over in achter. sides: de twee randen van onder naar boven; soft: breedte van de overgang. */
export function flank(back, front, sides, soft) {
  const { width: w, height: h, data: d } = front,
    o = back.data,
    [Lf, Rt] = sides,
    mix = (i, t) => {
      for (let k = 0; k < 3; k++) o[i + k] += (d[i + k] - o[i + k]) * t;
    },
    at = (P, y) => {
      let b = P[0];
      for (const p of P) if (Math.abs(p[1] - y) < Math.abs(b[1] - y)) b = p;
      return b[0];
    },
    top = Math.min(Lf[Lf.length - 1][1], Rt[Rt.length - 1][1]),
    pad = soft ? w * 0.06 : 0;
  for (let y = Math.max(0, Math.round(top)); y < h; y++) {
    const l = at(Lf, y),
      q = at(Rt, y),
      m = (q - l) * (soft ?? 0.09);
    for (let x = Math.max(0, (l - pad) | 0); x < l + m && x < w; x++) mix((y * w + x) * 4, 1 - ss(l, l + m, x));
    for (let x = Math.min(w - 1, (q + pad) | 0); x > q - m && x >= 0; x--) mix((y * w + x) * 4, 1 - ss(0, m, q - x));
  }
}
/** Achterkant van de stof. kind: solid, striped, checked of iets anders (bloemen, dierenprint). Leeg = zelf meten. */
export function backside(im, cloth, kind) {
  const r = plain(im, cloth.box.map(Math.round), kind),
    { width: w, height: h, data: d } = im,
    o = r.data,
    mix = (i, t) => {
      for (let k = 0; k < 3; k++) o[i + k] += (d[i + k] - o[i + k]) * t;
    };
  if (cloth.hip) {
    const y0 = cloth.hip;
    for (let y = Math.round(y0); y < h; y++) {
      const t = ss(y0, y0 + h * 0.16, y);
      for (let x = 0; x < w; x++) mix((y * w + x) * 4, t);
    }
  } // broekspijpen: achter gelijk aan voor
  else if (cloth.sides) flank(r, im, cloth.sides, cloth.soft);
  return r;
}
function plain(im, box, kind) {
  const { width: w, height: h, data: d, solid: A } = im,
    [bx0, by0, bx1, by1] = box,
    out = new Uint8ClampedArray(w * h * 4),
    R = [],
    C = [],
    all = [[], [], []],
    bw = bx1 - bx0,
    bh = by1 - by0;
  for (let y = by0; y < by1; y += 3)
    for (let x = bx0; x < bx1; x += 3) if (A[y * w + x]) for (let k = 0; k < 3; k++) all[k].push(d[(y * w + x) * 4 + k]);
  const M = all.map(med),
    fillGap = (a) => {
      let l = a.findIndex(Boolean);
      if (l < 0) return a.map(() => M);
      for (let i = 0; i < a.length; i++)
        if (a[i]) l = i;
        else {
          let q = i;
          while (q < a.length && !a[q]) q++;
          a[i] = a[q < a.length && q - i < i - l ? q : l];
        }
      return a;
    };
  for (let y = 0; y < h; y++) {
    const s = [[], [], []];
    for (let x = bx0; x < bx1; x++) if (A[y * w + x]) for (let k = 0; k < 3; k++) s[k].push(d[(y * w + x) * 4 + k]);
    R.push(s[0].length > bw * 0.25 ? s.map(med) : null);
  }
  for (let x = 0; x < w; x++) {
    const s = [[], [], []];
    for (let y = by0; y < by1; y++)
      if (A[y * w + x] && R[y]) for (let k = 0; k < 3; k++) s[k].push(d[(y * w + x) * 4 + k] - R[y][k] + M[k]);
    C.push(s[0].length > bh * 0.25 ? s.map(med) : null);
  }
  fillGap(R);
  fillGap(C);
  // langzame verschillen zijn schaduw; alleen wat snel wisselt is een streep
  const flat = (a, r) => {
      const s = smooth(a, r);
      return a.map((v, i) => v.map((q, k) => q - s[i][k]));
    },
    Rh = flat(R, Math.round(bh * 0.09)),
    Ch = flat(C, Math.round(bw * 0.09)),
    Rw = flat(R, Math.round(bh * 0.28)),
    Cw = flat(C, Math.round(bw * 0.28)),
    pow = (a, p, q) => Math.sqrt(a.slice(p, q).reduce((s, v) => s + v[0] ** 2 + v[1] ** 2 + v[2] ** 2, 0) / Math.max(1, q - p) / 3),
    sr = pow(Rh, by0, by1),
    sc = pow(Ch, bx0, bx1);
  const type = kind || (sr > 9 && sc > 7 ? "checked" : sr > 9 || sc > 9 ? "striped" : "solid");
  if (type !== "solid" && type !== "graphic") {
    const lock = type === "striped" ? (sr >= sc ? "rows" : "cols") : null,
      q = quilt(
        im,
        [bx0 + bw * 0.04, lock === "rows" ? 0 : by0 + bh * 0.15, bx1 - bw * 0.04, lock === "rows" ? h : by1 - bh * 0.05].map(Math.round),
        w,
        h,
        Math.round(bw * (lock ? 0.13 : 0.2)),
        lock,
      );
    if (q) return { width: w, height: h, data: q, type, sr, sc };
  }
  const rows = type === "striped" && sr >= sc * 0.8 ? 1 : 0,
    cols = type === "striped" && sc > sr * 0.8 ? 1 : 0;
  // korrel van de stof: fijne afwijkingen uit een rustig stuk, gespiegeld herhaald
  const P = Math.max(12, Math.round(bw * 0.24));
  let best = null,
    bv = Infinity;
  for (let y = by0; y + P < by1; y += P >> 2)
    for (let x = bx0; x + P < bx1; x += P >> 2) {
      let s = 0,
        n = 0,
        e = 0;
      for (let b = 0; b < P; b += 3)
        for (let a = 0; a < P; a += 3) {
          const i = (y + b) * w + x + a;
          if (!A[i]) {
            e++;
            continue;
          }
          for (let k = 0; k < 3; k++) {
            const v = d[i * 4 + k] - (M[k] + Rh[y + b][k] * rows + Ch[x + a][k] * cols);
            s += v * v;
          }
          n++;
        }
      if (e) continue;
      s /= n;
      if (s < bv) {
        bv = s;
        best = [x, y];
      }
    }
  const grain = (x, y, k) => {
    if (!best) return 0;
    const f = (v) => {
        v = ((v % (2 * P)) + 2 * P) % (2 * P);
        return v < P ? v : 2 * P - 1 - v;
      },
      a = best[0] + f(x),
      b = best[1] + f(y),
      i = (b * w + a) * 4;
    let s = 0,
      n = 0;
    for (let q = -3; q <= 3; q += 3)
      for (let p = -3; p <= 3; p += 3) {
        const X = Math.max(0, Math.min(w - 1, a + p)),
          Y = Math.max(0, Math.min(h - 1, b + q));
        s += d[(Y * w + X) * 4 + k];
        n++;
      }
    return Math.max(-7, Math.min(7, (d[i + k] - s / n) * 0.45));
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) out[i + k] = M[k] + Rw[y][k] * rows + Cw[x][k] * cols + grain(x, y, k);
      out[i + 3] = 255;
    }
  return { width: w, height: h, data: out, type, sr, sc };
}
/** Binnenkant: donkerder en matter; rond de hals zie je op de foto al de echte binnenkant. */
export function inside(im, tint) {
  const { width: w, height: h, data: d } = im,
    out = new Uint8ClampedArray(d.length),
    c =
      tint ||
      [0, 1, 2].map((k) => {
        let s = 0,
          n = 0;
        for (let i = k; i < d.length; i += 4 * 17)
          if (im.solid[(i / 4) | 0]) {
            s += d[i];
            n++;
          }
        return s / Math.max(1, n);
      });
  for (let i = 0; i < d.length; i += 4) {
    for (let k = 0; k < 3; k++) out[i + k] = (d[i + k] * 0.35 + c[k] * 0.65) * 0.86;
    out[i + 3] = 255;
  }
  return { width: w, height: h, data: out };
}
