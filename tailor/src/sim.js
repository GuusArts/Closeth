// Stofsimulatie: XPBD met kleine stapjes. Draden rekken nauwelijks, scheef trekken mag een beetje, buigen makkelijk.
/** fields: [romp en benen, hele lichaam]. cloth.group zegt per punt welk veld telt. */
export function simulate(cloth, fields, opt = {}) {
  const s = sew(cloth, fields, opt);
  while (!s.done) s.step(20);
  return { move: s.move(), start: s.start };
}
/** Zelfde, maar in stukjes: zo kun je de stof zien vallen en blijft het scherm reageren. */
export function sew(cloth, fields, opt = {}) {
  const field = fields[0],
    group = cloth.group,
    d1 = fields[1]?.d ?? field.d;
  const { pos, a, b, rest, soft, hold, tie } = cloth,
    n = pos.length / 3,
    m = a.length,
    prev = pos.slice(),
    start = pos.slice();
  const frames = opt.frames ?? 110,
    sub = opt.sub ?? 12,
    dt = 1 / 60 / sub,
    g = (opt.gravity ?? 981) * dt * dt,
    thick = opt.thick ?? 0.35,
    mu = opt.friction ?? 0.35;
  const al = new Float32Array(m);
  for (let i = 0; i < m; i++) al[i] = soft[i] / (dt * dt);
  const { d: d0, h, o } = field,
    [nx, ny, nz] = field.n,
    inv = 1 / h,
    sx = 1,
    sy = nx,
    sz = nx * ny;
  const floor = opt.floor ?? -1e9;
  let f = 0;
  const frame = () => {
    const damp = f < frames * 0.7 ? 0.995 : f < frames * 0.9 ? 0.97 : 0.9,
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
      for (let i = 0; i < m; i++) {
        const p = a[i] * 3,
          q = b[i] * 3,
          x = pos[p] - pos[q],
          y = pos[p + 1] - pos[q + 1],
          z = pos[p + 2] - pos[q + 2],
          l = Math.sqrt(x * x + y * y + z * z) + 1e-9,
          c = (l - rest[i]) / ((2 + al[i]) * l);
        pos[p] -= x * c;
        pos[p + 1] -= y * c;
        pos[p + 2] -= z * c;
        pos[q] += x * c;
        pos[q + 1] += y * c;
        pos[q + 2] += z * c;
      }
      if (tie) {
        const u = f < frames * 0.4 ? 0 : Math.min(1, (f - frames * 0.4) / (frames * 0.25));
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
      if (hold)
        for (let i = 0; i < hold.length; i++) {
          const k = hold[i].i * 3;
          pos[k + 1] += (hold[i].y - pos[k + 1]) * 0.25;
        }
      for (let i = 0; i < n; i++) {
        const d = group && group[i] ? d1 : d0,
          k = i * 3,
          X = (pos[k] - o[0]) * inv,
          Y = (pos[k + 1] - o[1]) * inv,
          Z = (pos[k + 2] - o[2]) * inv;
        const x = X | 0,
          y = Y | 0,
          z = Z | 0;
        if (X < 0 || Y < 0 || Z < 0 || x >= nx - 1 || y >= ny - 1 || z >= nz - 1) continue;
        const q = x + nx * (y + ny * z),
          fx = X - x,
          fy = Y - y,
          fz = Z - z;
        const c000 = d[q],
          c100 = d[q + sx],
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
          dist = y0 + (y1 - y0) * fz - thick;
        if (dist >= 0) continue;
        const e0 = c100 - c000,
          e1 = c110 - c010,
          e2 = c101 - c001,
          e3 = c111 - c011;
        let gx = (e0 * (1 - fy) + e1 * fy) * (1 - fz) + (e2 * (1 - fy) + e3 * fy) * fz,
          gy = (x10 - x00) * (1 - fz) + (x11 - x01) * fz,
          gz = y1 - y0;
        const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9;
        gx /= gl;
        gy /= gl;
        gz /= gl;
        const push = Math.min(-dist, 0.6);
        pos[k] += gx * push;
        pos[k + 1] += gy * push;
        pos[k + 2] += gz * push;
        // wrijving: stof blijft op de schouders liggen
        const vx = pos[k] - prev[k],
          vy = pos[k + 1] - prev[k + 1],
          vz = pos[k + 2] - prev[k + 2],
          vn = vx * gx + vy * gy + vz * gz,
          tx = vx - gx * vn,
          ty = vy - gy * vn,
          tz = vz - gz * vn,
          tl = Math.sqrt(tx * tx + ty * ty + tz * tz) + 1e-9,
          w = Math.min(1, (mu * push) / tl + 0.02);
        pos[k] -= tx * w;
        pos[k + 1] -= ty * w;
        pos[k + 2] -= tz * w;
      }
      for (let k = 1; k < pos.length; k += 3)
        if (pos[k] < floor) {
          pos[k] = floor;
          pos[k - 1] += (prev[k - 1] - pos[k - 1]) * 0.3;
          pos[k + 1] += (prev[k + 1] - pos[k + 1]) * 0.3;
        }
    }
  };
  return {
    start,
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
    move() {
      let m = 0;
      for (let i = 0; i < pos.length; i++) m = Math.max(m, Math.abs(pos[i] - prev[i]));
      return m / dt;
    },
  };
}
