// Het skelet: heupen, borst, armen, benen. Stof en breisel rekenen in de ruststand van het lichaam (canoniek);
// een houding is daar een paar draaiingen bovenop. Zo blijft één afstandsveld bruikbaar terwijl het lijf beweegt.
const step = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
/** a na b: eerst b toepassen, dan a. Matrices zijn 3 rijen van 4. */
const mul = (a, b) => {
  const o = new Array(12);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++)
      o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  return o;
};
const inv = (m) => {
  const [a, b, c, x, d, e, f, y, g, h, i, z] = m;
  return [a, d, g, -(a * x + d * y + g * z), b, e, h, -(b * x + e * y + h * z), c, f, i, -(c * x + f * y + i * z)];
};
const go = (m, p) => [0, 1, 2].map((r) => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3]);
/** Draaien om een punt: om x, dan z, dan y. */
const turn = (p, rx, ry, rz) => {
  const [a, b, c, d, e, f] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)],
    X = [1, 0, 0, 0, 0, a, -b, 0, 0, b, a, 0],
    Y = [c, 0, d, 0, 0, 1, 0, 0, -d, 0, c, 0],
    Z = [e, -f, 0, 0, f, e, 0, 0, 0, 0, 1, 0],
    R = mul(Y, mul(Z, X)),
    q = go(R, p);
  for (let i = 0; i < 3; i++) R[i * 4 + 3] = p[i] - q[i];
  return R;
};
/** Kortste draai die u op v legt, met punt p naar q. */
const aim = (u, v, p, q) => {
  const lu = Math.hypot(...u),
    lv = Math.hypot(...v),
    a = u.map((k) => k / lu),
    b = v.map((k) => k / lv),
    w = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    k = 1 / (1 + c),
    [x, y, z] = w,
    R = [
      c + x * x * k,
      x * y * k - z,
      x * z * k + y,
      0,
      x * y * k + z,
      c + y * y * k,
      y * z * k - x,
      0,
      x * z * k - y,
      y * z * k + x,
      c + z * z * k,
      0,
    ],
    r = go(R, p);
  for (let i = 0; i < 3; i++) R[i * 4 + 3] = q[i] - r[i];
  return R;
};

export const HIPS = 0,
  CHEST = 1,
  ARM = 2, // rechts, links
  FORE = 4,
  THIGH = 6,
  SHIN = 8,
  FOOT = 10,
  BONES = 12;
/** Een houding in rust. Hoeken in radialen, maten in cm. arm: [opzij, naar voren, elleboog] per kant. */
export const rest = () => ({
  x: 0,
  y: 0,
  z: 0,
  turn: 0,
  tilt: 0,
  twist: 0,
  lean: 0,
  bow: 0,
  breath: 0,
  arm: [0, 0, 0, 0, 0, 0],
  lift: [0, 0],
  fwd: [0, 0],
});

export class Rig {
  constructor(body) {
    this.body = body;
    this.sh = [body.point(1, 0), body.point(-1, 0)];
    this.el = [body.point(1, 28), body.point(-1, 28)];
    this.dir = body.dir(1, 0);
    this.fore = [body.dir(1, 54), body.dir(-1, 54)];
    this.m = [...Array(BONES)].map(() => ID.slice());
    this.still = true;
  }
  /** Zet de botten in houding p. */
  set(p) {
    const m = this.m;
    m[HIPS] = turn([0, 92, -1], 0, p.turn, p.tilt);
    m[HIPS][3] += p.x;
    m[HIPS][7] += p.y;
    m[HIPS][11] += p.z;
    m[CHEST] = mul(m[HIPS], turn([0, 104, -0.5], p.bow, p.twist, p.lean));
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1,
        [out, fwd, el] = p.arm.slice(i * 3, i * 3 + 3);
      m[ARM + i] = mul(m[CHEST], turn(this.sh[i], -fwd, 0, s * out));
      m[FORE + i] = mul(m[ARM + i], turn(this.el[i], -el, 0, 0));
      // been: de voet staat vast, de knie vangt het verschil op
      const H = [9 * s, 86, -0.9],
        K = [9 * s, 47, 0.2],
        A = [9.4 * s, 9, -1.6],
        h = go(m[HIPS], H),
        a = [A[0], A[1] + p.lift[i], A[2] + p.fwd[i]],
        d = a.map((v, k) => v - h[k]),
        L = Math.hypot(...d),
        l1 = 39.02,
        l2 = 38.05,
        D = Math.min(L, l1 + l2 - 0.02),
        q = (l1 * l1 - l2 * l2 + D * D) / (2 * D),
        up = Math.sqrt(Math.max(0, l1 * l1 - q * q)),
        u = d.map((v) => v / L),
        f = [-u[0] * u[2], -u[1] * u[2], 1 - u[2] * u[2]],
        fl = Math.hypot(...f),
        k = [0, 1, 2].map((e) => h[e] + (u[e] * q * L) / D + (f[e] / fl) * up);
      m[THIGH + i] = aim(
        [K[0] - H[0], K[1] - H[1], K[2] - H[2]],
        k.map((v, e) => v - h[e]),
        H,
        h,
      );
      m[SHIN + i] = aim(
        [A[0] - K[0], A[1] - K[1], A[2] - K[2]],
        a.map((v, e) => v - k[e]),
        K,
        k,
      );
      m[FOOT + i] = [1, 0, 0, a[0] - A[0], 0, 1, 0, a[1] - A[1], 0, 0, 1, a[2] - A[2]];
    }
    this.inv = m.map(inv);
    return this;
  }
  /** Bij welke botten hoort elk punt? group: 1 = mouw, legs: volgt het stuk de benen? skin: het lijf zelf, waar mouw en romp één geheel zijn. */
  bind(pos, group, legs, skin = false) {
    const n = pos.length / 3,
      id = new Uint8Array(n * 4),
      wt = new Float32Array(n * 4),
      S = this.sh[0],
      u = this.dir;
    for (let i = 0; i < n; i++) {
      const px = pos[i * 3],
        x = Math.abs(px),
        y = pos[i * 3 + 1],
        z = pos[i * 3 + 2],
        s = px < 0 ? 1 : 0,
        W = [];
      let arm = 0;
      const t = (x - S[0]) * u[0] + (y - S[1]) * u[1] + (z - S[2]) * u[2],
        // het lijf zelf: de grens loopt precies tussen arm en ribben, zodat er niets blijft hangen als de arm omhoog gaat
        lo = skin ? Math.max(13.4, S[0] + ((y - S[1]) * u[0]) / u[1] - 5.6) : 14.5 + 4 * Math.max(0, Math.min(1, (137 - y) / 20)),
        near = step(lo, lo + (skin ? 2.2 : 3), x) * step(-1, 7, t);
      if (skin) arm = near;
      else if (group?.[i]) arm = Math.max(near, step(13, 24, t));
      else arm = near * step(112, 128, y) * 0.6;
      const fore = step(24, 32, t) * (skin || group?.[i] ? 1 : 0),
        rump = 1 - arm;
      if (arm > 0) W.push([ARM + s, arm * (1 - fore)], [FORE + s, arm * fore]);
      const leg = legs ? step(91, 79, y) : 0,
        top = step(97, 117, y);
      W.push([CHEST, rump * top]);
      const hip = rump * (1 - top);
      W.push([HIPS, hip * (1 - leg)]);
      if (leg > 0) {
        const r = step(-2.5, 2.5, px),
          sh = step(51, 43, y),
          ft = skin ? step(11, 7, y) : 0;
        for (const [q, k] of [
          [0, r],
          [1, 1 - r],
        ])
          W.push([THIGH + q, hip * leg * k * (1 - sh)], [SHIN + q, hip * leg * k * sh * (1 - ft)], [FOOT + q, hip * leg * k * sh * ft]);
      }
      W.sort((a, b) => b[1] - a[1]);
      const sum = W.slice(0, 4).reduce((a, b) => a + b[1], 0) || 1;
      for (let k = 0; k < 4 && k < W.length; k++) {
        id[i * 4 + k] = W[k][0];
        wt[i * 4 + k] = W[k][1] / sum;
      }
    }
    return { id, wt };
  }
  /** Gemengde matrix per punt, heen (M) en terug (I). */
  blend(b, M, I) {
    const n = b.id.length / 4,
      { m, inv: v } = this;
    for (let i = 0; i < n; i++) {
      const o = i * 12;
      for (let c = 0; c < 12; c++) M[o + c] = I[o + c] = 0;
      for (let k = 0; k < 4; k++) {
        const w = b.wt[i * 4 + k];
        if (!w) continue;
        const A = m[b.id[i * 4 + k]],
          B = v[b.id[i * 4 + k]];
        for (let c = 0; c < 12; c++) {
          M[o + c] += A[c] * w;
          I[o + c] += B[c] * w;
        }
      }
    }
  }
}
