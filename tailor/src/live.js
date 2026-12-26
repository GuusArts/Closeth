// Stof die blijft bewegen. Het naaien legt de plooien één keer precies neer; daarna beweegt een grove kooi van stofpunten
// met massa, traagheid en botsingen, en buigt de grafische kaart de fijne plooien daarin mee.
import { carry, touch } from "./sim.js";

export const WIDE = 256; // breedte van het plaatje met punten (plek en richting om en om)
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Afstand tot een veld, op één punt. */
export function probe(field, x, y, z) {
  const { d, h, o } = field,
    [nx, ny, nz] = field.n,
    X = Math.max(0, Math.min(nx - 1.001, (x - o[0]) / h)),
    Y = Math.max(0, Math.min(ny - 1.001, (y - o[1]) / h)),
    Z = Math.max(0, Math.min(nz - 1.001, (z - o[2]) / h)),
    i = X | 0,
    j = Y | 0,
    k = Z | 0,
    u = X - i,
    v = Y - j,
    w = Z - k,
    q = i + nx * (j + ny * k),
    L = nx * ny,
    m = (a) => (d[a] * (1 - u) + d[a + 1] * u) * (1 - v) + (d[a + nx] * (1 - u) + d[a + nx + 1] * u) * v;
  return m(q) * (1 - w) + m(q + L) * w;
}

export class Live {
  /** coarse: draden van de grove stof, fine: het genaaide stuk, fields: waar het tegenaan botst, waist: hoogte waar het aan hangt. */
  constructor(coarse, fine, fields, rig, { hang = 138, floppy = 1, damp = 3.4, floor = 1.2 } = {}) {
    const n = (this.n = fine.coarse),
      p0 = (this.p0 = fine.pos.slice(0, n * 3)),
      group = coarse.group;
    this.pos = p0.slice();
    this.prev = p0.slice();
    this.rig = rig;
    this.floor = floor;
    this.damp = damp;
    this.b = rig.bind(p0, group, true);
    this.M = new Float32Array(n * 12);
    this.I = new Float32Array(n * 12);
    this.I0 = new Float32Array(n * 12);
    this.go = new Float32Array(n * 3);
    rig.blend(this.b, this.M, this.I);
    // hoe strak zit elk punt? Wat op het lichaam ligt gaat mee, wat vrij hangt slingert als een slinger van die lengte
    const near = new Float32Array(n),
      reach = new Float32Array(n), // verder dan dit komt stof niet van zijn plek: hij zit aan de rest vast
      pull = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [p0[i * 3], p0[i * 3 + 1], p0[i * 3 + 2]],
        d = probe(group[i] && fields[1] ? fields[1] : fields[0], x, y, z),
        free = smooth(0.35, 2.6, d);
      near[i] = Math.min(0.35, d - 0.03);
      const long = Math.max(3, Math.min(60, hang - y)),
        len = group[i] ? 2.5 + 7 * free : 4 + free * long;
      pull[i] = 981 / len / floppy;
      reach[i] = group[i] ? 0.7 + Math.min(4, Math.max(0, d)) * 0.8 : 0.8 + free * (1.5 + 0.24 * long * Math.min(1.2, floppy));
    }
    // draden: korter dan geknipt mag (dan zit er een plooi), langer niet
    const { a, b, rest, soft } = coarse,
      m = a.length;
    this.a = a;
    this.bb = b;
    this.l0 = new Float32Array(m);
    this.lim = new Float32Array(m);
    this.k = new Float32Array(m);
    const thin = soft.reduce((s, v) => Math.min(s, v), 1);
    for (let i = 0; i < m; i++) {
      const p = a[i] * 3,
        q = b[i] * 3,
        l = Math.hypot(p0[p] - p0[q], p0[p + 1] - p0[q + 1], p0[p + 2] - p0[q + 2]);
      this.l0[i] = l;
      const thread = soft[i] <= thin * 1.01;
      this.lim[i] = thread ? Math.max(l, rest[i]) : 1e9;
      this.k[i] = thread ? 0.14 : 0.1;
    }
    // buren middelen: geen losse punten die harder slingeren dan de rest
    for (let r = 0; r < 4; r++) {
      const s = pull.slice(),
        c = new Float32Array(n).fill(1);
      for (let i = 0; i < m; i++) {
        s[a[i]] += pull[b[i]];
        s[b[i]] += pull[a[i]];
        c[a[i]]++;
        c[b[i]]++;
      }
      for (let i = 0; i < n; i++) pull[i] = s[i] / c[i];
    }
    this.pull = pull;
    this.reach = reach;
    this.S = { pos: this.pos, prev: this.prev, n, group, fields, near, mu: 0.3, M: this.M, I: this.I, go: this.go };
    const Q = [];
    for (const P of fine.panels) {
      const G = P.ids;
      for (let i = 0; i + 2 < G.length; i += 2)
        for (let j = 0; j + 2 < G[0].length; j += 2) {
          const q = [G[i][j], G[i + 2][j], G[i + 2][j + 2], G[i][j + 2]];
          Q.push(...(P.o > 0 ? q : q.reverse()));
        }
    }
    this.quads = Int32Array.from(Q);
    this.N = new Float32Array(n * 3);
    this.high = Math.ceil((n * 2) / WIDE);
    this.data = new Float32Array(WIDE * this.high * 4);
    this.write();
    this.n0 = this.N.slice();
    this.sub = 4;
  }
  /**
   * Twee lagen over elkaar: de binnenste kan niet door de buitenste heen zwaaien, en de buitenste niet naar binnen.
   * Per punt: hoe ver mag het van zijn plek naar buiten (out) en naar binnen (into)?
   */
  static layer(inner, outer, far = 4.5) {
    const cells = new Map(),
      key = (x, y, z) => ((x + 512) << 20) | ((y + 512) << 10) | (z + 512),
      c = (v) => Math.floor(v / far);
    for (let i = 0; i < outer.n; i++) {
      const k = key(c(outer.p0[i * 3]), c(outer.p0[i * 3 + 1]), c(outer.p0[i * 3 + 2]));
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(i);
    }
    inner.out ??= new Float32Array(inner.n).fill(1e9);
    outer.into ??= new Float32Array(outer.n).fill(1e9);
    const P = inner.p0,
      Q = outer.p0,
      N = inner.n0;
    for (let i = 0; i < inner.n; i++) {
      const [x, y, z] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
      let best = far * far,
        to = -1;
      for (let a = -1; a < 2; a++)
        for (let b = -1; b < 2; b++)
          for (let e = -1; e < 2; e++)
            for (const j of cells.get(key(c(x) + a, c(y) + b, c(z) + e)) || []) {
              const d = (Q[j * 3] - x) ** 2 + (Q[j * 3 + 1] - y) ** 2 + (Q[j * 3 + 2] - z) ** 2;
              if (d < best) [best, to] = [d, j];
              // elk punt van de buitenste laag dat hier dichtbij ligt mag maar een stukje naar binnen
              const g = (Q[j * 3] - x) * N[i * 3] + (Q[j * 3 + 1] - y) * N[i * 3 + 1] + (Q[j * 3 + 2] - z) * N[i * 3 + 2];
              if (d < 9) outer.into[j] = Math.min(outer.into[j], Math.max(0.1, g * 0.45));
            }
      if (to < 0) continue;
      const g = (Q[to * 3] - x) * N[i * 3] + (Q[to * 3 + 1] - y) * N[i * 3 + 1] + (Q[to * 3 + 2] - z) * N[i * 3 + 2];
      inner.out[i] = Math.min(inner.out[i], Math.max(0.1, g * 0.45));
    }
  }
  /** Eén beeldje verder. w, al: draaisnelheid en -versnelling van het lijf om zijn as. gust: een zuchtje wind [x, z] in cm/s². */
  step(dt, w = 0, al = 0, gust = null) {
    const { pos, prev, n, p0, M, I, go, S, a, bb, l0, lim, k: soft, pull, reach, sub: SUB } = this,
      h = dt / SUB,
      h2 = h * h,
      keep = Math.exp(-this.damp * h),
      m = a.length;
    this.I0.set(I);
    this.rig.blend(this.b, M, I);
    if (this.had && this.had !== SUB) for (let i = 0; i < pos.length; i++) prev[i] = pos[i] - ((pos[i] - prev[i]) * this.had) / SUB;
    this.had = SUB;
    carry(pos, this.I0, M, go, SUB);
    const T = (this.T ??= new Float32Array(n * 3));
    for (let i = 0, k = 0, e = 0; i < n; i++, k += 3, e += 12) {
      const x = p0[k],
        y = p0[k + 1],
        z = p0[k + 2];
      T[k] = M[e] * x + M[e + 1] * y + M[e + 2] * z + M[e + 3];
      T[k + 1] = M[e + 4] * x + M[e + 5] * y + M[e + 6] * z + M[e + 7];
      T[k + 2] = M[e + 8] * x + M[e + 9] * y + M[e + 10] * z + M[e + 11];
    }
    const { out, into, n0 } = this,
      far = out || into,
      R = far && (this.R ??= new Float32Array(n * 3));
    if (far)
      for (let i = 0, k = 0, e = 0; i < n; i++, k += 3, e += 12) {
        const x = n0[k],
          y = n0[k + 1],
          z = n0[k + 2];
        R[k] = M[e] * x + M[e + 1] * y + M[e + 2] * z;
        R[k + 1] = M[e + 4] * x + M[e + 5] * y + M[e + 6] * z;
        R[k + 2] = M[e + 8] * x + M[e + 9] * y + M[e + 10] * z;
      }
    let most = 0;
    for (let s = 0; s < SUB; s++) {
      const last = s === SUB - 1;
      for (let i = 0, k = 0; i < n; i++, k += 3) {
        const x = pos[k],
          y = pos[k + 1],
          z = pos[k + 2];
        // snelheid ten opzichte van het lijf dempen, niet de snelheid zelf: stof en lijf bewegen samen
        let vx = (x - prev[k] - go[k]) * keep,
          vy = (y - prev[k + 1] - go[k + 1]) * keep,
          vz = (z - prev[k + 2] - go[k + 2]) * keep;
        const c = Math.min(0.5, pull[i] * h2);
        // draaien: naar buiten geslingerd, achterblijven bij het versnellen, en de afbuiging die daarbij hoort
        vx += (w * w * x - al * z) * h2 - 2 * w * vz * h + (T[k] - x) * c;
        vy += (T[k + 1] - y) * c;
        vz += (w * w * z + al * x) * h2 + 2 * w * vx * h + (T[k + 2] - z) * c;
        if (gust) {
          const f = h2 * (0.4 + 0.6 * Math.sin(y * 0.11 + x * 0.07 + gust[2])) * Math.min(1, 40 / pull[i]);
          vx += gust[0] * f;
          vz += gust[1] * f;
        }
        const v = Math.abs(vx) + Math.abs(vy) + Math.abs(vz);
        if (v > 1.6) {
          vx *= 1.6 / v;
          vy *= 1.6 / v;
          vz *= 1.6 / v;
        }
        if (last && v > most) most = v;
        prev[k] = x;
        prev[k + 1] = y;
        prev[k + 2] = z;
        pos[k] = x + vx + go[k];
        pos[k + 1] = y + vy + go[k + 1];
        pos[k + 2] = z + vz + go[k + 2];
      }
      for (let i = 0, k = 0; i < n; i++, k += 3) {
        const x = pos[k] - T[k],
          y = pos[k + 1] - T[k + 1],
          z = pos[k + 2] - T[k + 2],
          l = x * x + y * y + z * z,
          r = reach[i];
        if (l > r * r) {
          const c = 1 - (1 - r / Math.sqrt(l)) * 0.5;
          pos[k] = T[k] + x * c;
          pos[k + 1] = T[k + 1] + y * c;
          pos[k + 2] = T[k + 2] + z * c;
        }
      }
      for (let i = 0; i < m; i++) {
        const p = a[i] * 3,
          q = bb[i] * 3,
          x = pos[p] - pos[q],
          y = pos[p + 1] - pos[q + 1],
          z = pos[p + 2] - pos[q + 2],
          l = Math.sqrt(x * x + y * y + z * z) + 1e-9;
        const c = l > lim[i] ? (0.48 * (l - lim[i]) + soft[i] * (lim[i] - l0[i])) / l : (soft[i] * (l - l0[i])) / l;
        pos[p] -= x * c;
        pos[p + 1] -= y * c;
        pos[p + 2] -= z * c;
        pos[q] += x * c;
        pos[q + 1] += y * c;
        pos[q + 2] += z * c;
      }
      if (far)
        for (let i = 0, k = 0; i < n; i++, k += 3) {
          const q = (pos[k] - T[k]) * R[k] + (pos[k + 1] - T[k + 1]) * R[k + 1] + (pos[k + 2] - T[k + 2]) * R[k + 2],
            c = out && q > out[i] ? out[i] - q : into && q < -into[i] ? -into[i] - q : 0;
          if (c) {
            pos[k] += R[k] * c;
            pos[k + 1] += R[k + 1] * c;
            pos[k + 2] += R[k + 2] * c;
          }
        }
      touch(S);
      for (let k = 1; k < pos.length; k += 3) if (pos[k] < this.floor && p0[k] >= this.floor) pos[k] = this.floor;
    }
    this.speed = most / h; // cm/s ten opzichte van het lijf
    this.write();
  }
  /** Meteen op zijn plek, zonder te slingeren. */
  rest() {
    this.rig.blend(this.b, this.M, this.I);
    for (let i = 0, k = 0, e = 0; i < this.n; i++, k += 3, e += 12)
      for (let r = 0; r < 3; r++)
        this.pos[k + r] = this.prev[k + r] =
          this.M[e + r * 4] * this.p0[k] +
          this.M[e + r * 4 + 1] * this.p0[k + 1] +
          this.M[e + r * 4 + 2] * this.p0[k + 2] +
          this.M[e + r * 4 + 3];
    this.write();
  }
  /** Plek en richting van elk punt in het plaatje zetten dat de grafische kaart leest. */
  write() {
    const { pos, N, quads: Q, data: D, n } = this;
    N.fill(0);
    for (let i = 0; i < Q.length; i += 4) {
      const a = Q[i] * 3,
        b = Q[i + 1] * 3,
        c = Q[i + 2] * 3,
        d = Q[i + 3] * 3,
        ux = pos[c] - pos[a],
        uy = pos[c + 1] - pos[a + 1],
        uz = pos[c + 2] - pos[a + 2],
        vx = pos[d] - pos[b],
        vy = pos[d + 1] - pos[b + 1],
        vz = pos[d + 2] - pos[b + 2],
        x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      N[a] += x;
      N[a + 1] += y;
      N[a + 2] += z;
      N[b] += x;
      N[b + 1] += y;
      N[b + 2] += z;
      N[c] += x;
      N[c + 1] += y;
      N[c + 2] += z;
      N[d] += x;
      N[d + 1] += y;
      N[d + 2] += z;
    }
    for (let i = 0, k = 0, e = 0; i < n; i++, k += 3, e += 8) {
      const l = 1 / (Math.sqrt(N[k] * N[k] + N[k + 1] * N[k + 1] + N[k + 2] * N[k + 2]) || 1);
      N[k] *= l;
      N[k + 1] *= l;
      N[k + 2] *= l;
      D[e] = pos[k];
      D[e + 1] = pos[k + 1];
      D[e + 2] = pos[k + 2];
      D[e + 4] = N[k];
      D[e + 5] = N[k + 1];
      D[e + 6] = N[k + 2];
    }
    if (this.tex) this.tex.needsUpdate = true;
  }
}
