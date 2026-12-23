// Stofsimulatie: XPBD met kleine stapjes. Draden rekken nauwelijks, scheef trekken mag een beetje, buigen makkelijk.

/**
 * Botsen met het lichaam, met wrijving. S: { pos, prev, n, group, fields: [romp en benen, hele lichaam], thick, mu }.
 * Beweegt het lichaam (S.M), dan wordt elk punt eerst teruggerekend naar de ruststand; S.go is hoe ver het lichaam daar per stapje opschuift.
 */
export function touch(S) {
  const { pos, prev, n, group, fields, thick, mu, M, I, go, near } = S,
    { h, o } = fields[0],
    [nx, ny, nz] = fields[0].n,
    d0 = fields[0].d,
    d1 = fields[1]?.d ?? d0,
    inv = 1 / h,
    sy = nx,
    sz = nx * ny;
  for (let i = 0; i < n; i++) {
    const k = i * 3,
      e = i * 12;
    let px = pos[k],
      py = pos[k + 1],
      pz = pos[k + 2];
    if (M) {
      const x = px,
        y = py,
        z = pz;
      px = I[e] * x + I[e + 1] * y + I[e + 2] * z + I[e + 3];
      py = I[e + 4] * x + I[e + 5] * y + I[e + 6] * z + I[e + 7];
      pz = I[e + 8] * x + I[e + 9] * y + I[e + 10] * z + I[e + 11];
    }
    const d = group && group[i] ? d1 : d0,
      X = (px - o[0]) * inv,
      Y = (py - o[1]) * inv,
      Z = (pz - o[2]) * inv,
      x = X | 0,
      y = Y | 0,
      z = Z | 0;
    if (X < 0 || Y < 0 || Z < 0 || x >= nx - 1 || y >= ny - 1 || z >= nz - 1) continue;
    const q = x + nx * (y + ny * z),
      fx = X - x,
      fy = Y - y,
      fz = Z - z;
    const c000 = d[q],
      c100 = d[q + 1],
      c010 = d[q + sy],
      c110 = d[q + sy + 1],
      c001 = d[q + sz],
      c101 = d[q + sz + 1],
      c011 = d[q + sz + sy],
      c111 = d[q + sz + sy + 1];
    const x00 = c000 + (c100 - c000) * fx,
      x10 = c010 + (c110 - c010) * fx,
      x01 = c001 + (c101 - c001) * fx,
      x11 = c011 + (c111 - c011) * fx;
    const y0 = x00 + (x10 - x00) * fy,
      y1 = x01 + (x11 - x01) * fy,
      dist = y0 + (y1 - y0) * fz - (near ? near[i] : thick);
    if (dist >= 0) continue;
    const e0 = c100 - c000,
      e1 = c110 - c010,
      e2 = c101 - c001,
      e3 = c111 - c011;
    let gx = (e0 * (1 - fy) + e1 * fy) * (1 - fz) + (e2 * (1 - fy) + e3 * fy) * fz,
      gy = (x10 - x00) * (1 - fz) + (x11 - x01) * fz,
      gz = y1 - y0;
    if (M) {
      const a = gx,
        b = gy,
        c = gz;
      gx = M[e] * a + M[e + 1] * b + M[e + 2] * c;
      gy = M[e + 4] * a + M[e + 5] * b + M[e + 6] * c;
      gz = M[e + 8] * a + M[e + 9] * b + M[e + 10] * c;
    }
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9;
    gx /= gl;
    gy /= gl;
    gz /= gl;
    const push = Math.min(-dist, 0.6);
    pos[k] += gx * push;
    pos[k + 1] += gy * push;
    pos[k + 2] += gz * push;
    // wrijving: stof blijft op de schouders liggen, en gaat mee als het lichaam beweegt
    let vx = pos[k] - prev[k],
      vy = pos[k + 1] - prev[k + 1],
      vz = pos[k + 2] - prev[k + 2];
    if (go) {
      vx -= go[k];
      vy -= go[k + 1];
      vz -= go[k + 2];
    }
    const vn = vx * gx + vy * gy + vz * gz,
      tx = vx - gx * vn,
      ty = vy - gy * vn,
      tz = vz - gz * vn,
      tl = Math.sqrt(tx * tx + ty * ty + tz * tz) + 1e-9,
      w = Math.min(1, (mu * push) / tl + 0.02);
    pos[k] -= tx * w;
    pos[k + 1] -= ty * w;
    pos[k + 2] -= tz * w;
  }
}
/** Hoe ver schuift het lichaam onder elk punt op tussen twee houdingen? Per stapje. */
export function carry(pos, I0, M1, out, sub) {
  for (let i = 0, k = 0, e = 0; k < pos.length; i++, k += 3, e += 12) {
    const x = pos[k],
      y = pos[k + 1],
      z = pos[k + 2],
      a = I0[e] * x + I0[e + 1] * y + I0[e + 2] * z + I0[e + 3],
      b = I0[e + 4] * x + I0[e + 5] * y + I0[e + 6] * z + I0[e + 7],
      c = I0[e + 8] * x + I0[e + 9] * y + I0[e + 10] * z + I0[e + 11];
    out[k] = (M1[e] * a + M1[e + 1] * b + M1[e + 2] * c + M1[e + 3] - x) / sub;
    out[k + 1] = (M1[e + 4] * a + M1[e + 5] * b + M1[e + 6] * c + M1[e + 7] - y) / sub;
    out[k + 2] = (M1[e + 8] * a + M1[e + 9] * b + M1[e + 10] * c + M1[e + 11] - z) / sub;
  }
}

/**
 * Naaien: de stof om het lichaam laten vallen, in stukjes zodat het scherm blijft reageren.
 * opt.pose: { rig, at(t) → houding }: het lichaam beweegt tijdens het naaien, bijvoorbeeld armen die zakken.
 */
export function sew(cloth, fields, opt = {}) {
  const { pos, a, b, rest, soft, hold, tie, yoke } = cloth,
    n = pos.length / 3,
    m = a.length,
    prev = pos.slice();
  const frames = opt.frames ?? 110,
    sub = opt.sub ?? 12,
    dt = 1 / 60 / sub,
    g = (opt.gravity ?? 981) * dt * dt,
    P = opt.pose,
    S = { pos, prev, n, group: cloth.group, fields, thick: opt.thick ?? 0.35, mu: opt.friction ?? 0.35 };
  const al = new Float32Array(m);
  const a3 = a.map((v) => v * 3),
    b3 = b.map((v) => v * 3),
    r2 = rest.map((v) => Math.max(1e-6, v * v));
  for (let i = 0; i < m; i++) al[i] = 1 / (2 + soft[i] / (dt * dt));
  const floor = opt.floor ?? -1e9;
  let f = 0,
    bind,
    I0;
  if (P) {
    bind = P.rig.bind(pos, cloth.group, cloth.kind === "trousers");
    S.M = new Float32Array(n * 12);
    S.I = new Float32Array(n * 12);
    I0 = new Float32Array(n * 12);
    S.go = new Float32Array(n * 3);
  }
  const pose = (t, first) => {
    if (!P) return;
    const p = P.at(t);
    if (!p) {
      S.M = S.I = S.go = null;
      return;
    }
    if (!S.M) return;
    I0.set(S.I);
    P.rig.set(p).blend(bind, S.M, S.I);
    if (first) {
      for (let i = 0; i < n; i++) {
        const k = i * 3,
          e = i * 12,
          [x, y, z] = [pos[k], pos[k + 1], pos[k + 2]];
        for (let r = 0; r < 3; r++)
          prev[k + r] = pos[k + r] = S.M[e + r * 4] * x + S.M[e + r * 4 + 1] * y + S.M[e + r * 4 + 2] * z + S.M[e + r * 4 + 3];
      }
      return;
    }
    carry(pos, I0, S.M, S.go, sub);
  };
  // te lange mouwen zakken niet over de hand maar stropen op bij de pols
  const wrist = () => {
    if (!P || !cloth.cuffs) return;
    for (const [s, ids, above] of cloth.cuffs.rows) {
      const i = s < 0 ? 1 : 0,
        m = P.rig.m[4 + i],
        e = P.rig.el[i],
        d0 = P.rig.fore[i],
        E = [0, 1, 2].map((r) => m[r * 4] * e[0] + m[r * 4 + 1] * e[1] + m[r * 4 + 2] * e[2] + m[r * 4 + 3]),
        d = [0, 1, 2].map((r) => m[r * 4] * d0[0] + m[r * 4 + 1] * d0[1] + m[r * 4 + 2] * d0[2]),
        far = cloth.cuffs.at - 28 - above;
      for (const v of ids) {
        const k = v * 3,
          q = (pos[k] - E[0]) * d[0] + (pos[k + 1] - E[1]) * d[1] + (pos[k + 2] - E[2]) * d[2] - far;
        if (q > 0) for (let r = 0; r < 3; r++) pos[k + r] -= d[r] * q * 0.2;
      }
    }
  };
  // de romp van een wijde trui hangt naast de arm, niet erdoorheen: opschuiven naar het midden
  const beside = (soft) => {
    const T = opt.arms,
      I = S.I;
    for (let i = 0; i < n; i++) {
      if (cloth.group[i]) continue;
      const k = i * 3,
        e = i * 12;
      let x = pos[k],
        y = pos[k + 1],
        z = pos[k + 2];
      if (I) {
        const a = x,
          b = y,
          c = z;
        x = I[e] * a + I[e + 1] * b + I[e + 2] * c + I[e + 3];
        y = I[e + 4] * a + I[e + 5] * b + I[e + 6] * c + I[e + 7];
        z = I[e + 8] * a + I[e + 9] * b + I[e + 10] * c + I[e + 11];
      }
      const q = Math.round(y) * 3;
      if (q < 0 || q >= T.length || y > 124 || T[q + 2] < 0) continue;
      const dz = z - T[q + 1],
        r = T[q + 2] * T[q + 2] - dz * dz;
      if (r <= 0) continue;
      const over = Math.abs(x) - (T[q] - Math.sqrt(r));
      if (over > 0) pos[k] -= Math.sign(x) * Math.min(0.5, over * soft);
    }
  };
  pose(0, !opt.posed);
  if (opt.posed && P) S.go.fill(0);
  const frame = () => {
    if (f) pose(f / frames);
    const t = f / frames,
      damp = opt.damp ? opt.damp(t) : t < 0.7 ? 0.995 : t < 0.9 ? 0.97 : 0.9,
      vmax = 1.2;
    for (let s = 0; s < sub; s++) {
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        let vx = (pos[k] - prev[k]) * damp,
          vy = (pos[k + 1] - prev[k + 1]) * damp - g,
          vz = (pos[k + 2] - prev[k + 2]) * damp;
        const v = Math.abs(vx) + Math.abs(vy) + Math.abs(vz);
        if (v > vmax) {
          vx *= vmax / v;
          vy *= vmax / v;
          vz *= vmax / v;
        }
        prev[k] = pos[k];
        prev[k + 1] = pos[k + 1];
        prev[k + 2] = pos[k + 2];
        pos[k] += vx;
        pos[k + 1] += vy;
        pos[k + 2] += vz;
      }
      // elke draad naar zijn lengte r. Zonder wortel: (l - r) / l is dicht bij de lengte gelijk aan 1 - 2r² / (l² + r²)
      for (let i = 0; i < m; i++) {
        const p = a3[i],
          q = b3[i],
          x = pos[p] - pos[q],
          y = pos[p + 1] - pos[q + 1],
          z = pos[p + 2] - pos[q + 2],
          r = r2[i],
          c = al[i] * (1 - (2 * r) / (x * x + y * y + z * z + r)),
          u = x * c,
          v = y * c,
          w = z * c;
        pos[p] -= u;
        pos[p + 1] -= v;
        pos[p + 2] -= w;
        pos[q] += u;
        pos[q + 1] += v;
        pos[q + 2] += w;
      }
      if (tie) {
        const u = opt.tied ? 1 : f < frames * 0.4 ? 0 : Math.min(1, (f - frames * 0.4) / (frames * 0.25));
        for (const [p, q, wide] of tie) {
          const i = p * 3,
            j = q * 3,
            x = pos[i] - pos[j],
            y = pos[i + 1] - pos[j + 1],
            z = pos[i + 2] - pos[j + 2],
            l = Math.sqrt(x * x + y * y + z * z) + 1e-9,
            w = 0.8 + (wide - 0.8) * u;
          if (l > w) {
            const c = ((l - w) / l) * 0.12;
            pos[i] -= x * c;
            pos[i + 1] -= y * c;
            pos[i + 2] -= z * c;
            pos[j] += x * c;
            pos[j + 1] += y * c;
            pos[j + 2] += z * c;
          }
        }
      }
      if (yoke) for (const [i, x] of yoke) pos[i * 3] += (x - pos[i * 3]) * 0.06;
      if (hold)
        for (let i = 0; i < hold.length; i++) {
          const k = hold[i].i * 3;
          pos[k + 1] += (hold[i].y - pos[k + 1]) * 0.25;
        }
      if (opt.arms && (!opt.posed || t > 0.3)) beside(0.3);
      wrist();
      touch(S);
      for (let k = 1; k < pos.length; k += 3)
        if (pos[k] < floor) {
          pos[k] = floor;
          pos[k - 1] += (prev[k - 1] - pos[k - 1]) * 0.3;
          pos[k + 1] += (prev[k + 1] - pos[k + 1]) * 0.3;
        }
    }
  };
  return {
    frames,
    get at() {
      return f;
    },
    get done() {
      return f >= frames;
    },
    step(k) {
      while (k-- > 0 && f < frames) {
        frame();
        f++;
      }
    },
  };
}
