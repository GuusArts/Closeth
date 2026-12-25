// Het maatje: een gebreid figuur dat je kleren draagt en laat zien wat het ervan vindt.
// Hoofd, handen en voeten zijn afstandsvelden (cm, y omhoog, z naar voren); het lijf volgt het lichaam waar de stof op viel.
// Het gezicht is een handvol draden en kralen waarvan elk punt meebeweegt, zodat de ene stemming in de andere overvloeit.
import * as THREE from "three";
import { bodyDist } from "./body.js";
import { STITCH } from "./knit.js";
import { BONES, CHEST, FOOT, FORE } from "./rig.js";
import { fibres, tile } from "./stof.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp = (a, b, t) => a + (b - a) * t,
  smin = (a, b, k) => {
    const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
    return b * (1 - h) + a * h - k * h * (1 - h);
  },
  ell = (x, y, z, c, r) => {
    const a = (x - c[0]) / r[0],
      b = (y - c[1]) / r[1],
      d = (z - c[2]) / r[2],
      q = Math.hypot(a, b, d),
      g = Math.hypot(a / r[0], b / r[1], d / r[2]);
    return (q * (q - 1)) / Math.max(g, 1e-6);
  },
  cap = (x, y, z, a, b, ra, rb, flat = 1) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2],
      t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy, (z - a[2] - t * dz) / flat) - (ra + (rb - ra) * t);
  };

/** Het hoofd, zonder hals. */
function head(px, y, z) {
  const x = Math.abs(px);
  let d = smin(ell(x, y, z, [0, 168.4, -1.2], [7.6, 9.8, 9.4]), ell(x, y, z, [0, 161, 1.9], [5.9, 6.6, 6.9]), 3);
  if (z > 1 && x < 7) {
    d = smin(d, ell(x, y, z, [0, 155.9, 6.9], [2.6, 1.9, 2.2]), 2.4); // kin
    d = -smin(-d, ell(x, y, z, [3.3, 166.9, 11.1], [2.9, 1.7, 2.6]), 2); // oogkassen
    d = smin(d, cap(x, y, z, [0, 167.4, 8.6], [0, 163.2, 9.9], 0.55, 1), 1.3);
    d = smin(d, ell(x, y, z, [0, 162.9, 9], [1.6, 0.8, 1.3]), 0.9); // neus
    d = smin(d, ell(x, y, z, [0, 159.4, 8.35], [2.3, 0.75, 0.9]), 1);
  }
  return smin(d, ell(x, y, z, [7.4, 164.6, -2], [0.75, 2.9, 1.8]), 1.2); // oren
}
/** Haargrens: hoe hoog begint het haar, gezien de diepte? Voor op het hoofd licht golvend. */
const HZ = [-12, -6, -2, 1, 4.5, 7, 10],
  HY = [157.5, 160.5, 167.6, 168.8, 171.2, 173.4, 174.6];
function hairline(x, z) {
  let y = z <= HZ[0] ? HY[0] : HY[6];
  for (let i = 1; i < 7; i++)
    if (z > HZ[i - 1] && z <= HZ[i]) {
      y = lerp(HY[i - 1], HY[i], (z - HZ[i - 1]) / (HZ[i] - HZ[i - 1]));
      break;
    }
  return y + (z > 4 ? 0.9 * Math.sin(x * 1.1 + 0.6) : 0);
}
/** De hand van rechts, met een stuk pols om in de mouw te steken. */
function hand(x, y, z) {
  const P = [29.6, 82.5, 2.6];
  let d = cap(x, y, z, [28.7, 87.4, 1.7], P, 2.3, 2.7, 1.35);
  d = smin(d, cap(x, y, z, [27.4, 99, -0.2], [28.7, 88, 1.6], 1.9, 2.35), 1.2);
  for (const [k, l, q] of [
    [3, 8, 1],
    [1.1, 8.9, 1.3],
    [-0.8, 8.3, 1.2],
    [-2.5, 6.7, 0.8],
  ]) {
    const a = [P[0], P[1] - 1.2, P[2] + k],
      b = [P[0] + q * 0.8, P[1] - l * 0.62, P[2] + k + 0.5],
      c = [P[0] + q * 0.4, P[1] - l - 1, P[2] + k + 1.6];
    d = smin(d, Math.min(cap(x, y, z, a, b, 1.12, 1.05), cap(x, y, z, b, c, 1.05, 0.9)), 0.7);
  }
  return smin(d, cap(x, y, z, [28.6, 85, 4.2], [27.6, 78.5, 7.3], 1.35, 1.05), 0.8);
}
/** Enkel met of zonder voet, rechts. */
const ankle = (x, y, z) => Math.max(cap(x, y, z, [9.2, 24, -0.9], [9.4, 5, -1.7], 4.6, 3.2), y - 17);
export const foot = (x, y, z) =>
  Math.max(
    smin(
      ankle(x, y, z),
      smin(cap(x, y, z, [9.4, 3.6, -3], [10.2, 3, 5.5], 3.2, 3.2), cap(x, y, z, [10.2, 2.6, 5.5], [11.4, 1.9, 13], 3.3, 2.4), 1.5),
      2.6,
    ),
    0.2 - y,
  );

/** Huid uit een afstandsveld: een punt per cel waar het teken wisselt, vierkantjes ertussen (surface nets). */
export function nets(f, lo, hi, h) {
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / h) + 1),
    [nx, ny, nz] = n,
    D = new Float32Array(nx * ny * nz),
    id = new Int32Array(nx * ny * nz).fill(-1),
    pos = [],
    idx = [];
  let e = 0;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[e++] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const c = [];
        let s = 0;
        for (let q = 0; q < 8; q++) {
          c.push(D[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]);
          if (c[q] < 0) s++;
        }
        if (!s || s === 8) continue;
        let x = 0,
          y = 0,
          z = 0,
          m = 0;
        for (let a = 0; a < 8; a++)
          for (const b of [1, 2, 4]) {
            if (a & b || c[a] < 0 === c[a | b] < 0) continue;
            const t = c[a] / (c[a] - c[a | b]);
            x += (a & 1) + (b === 1 ? t : 0);
            y += ((a >> 1) & 1) + (b === 2 ? t : 0);
            z += (a >> 2) + (b === 4 ? t : 0);
            m++;
          }
        id[at(i, j, k)] = pos.length / 3;
        pos.push(lo[0] + (i + x / m) * h, lo[1] + (j + y / m) * h, lo[2] + (k + z / m) * h);
      }
  const quad = (a, b, c, d, flip) => (flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d));
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const o = D[at(i, j, k)] < 0;
        if (o !== D[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !o);
        if (o !== D[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !o);
        if (o !== D[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !o);
      }
  return { pos, idx };
}
const grad = (f, x, y, z, e = 0.12) => {
  const a = f(x + e, y, z) - f(x - e, y, z),
    b = f(x, y + e, z) - f(x, y - e, z),
    c = f(x, y, z + e) - f(x, y, z - e),
    l = Math.hypot(a, b, c) || 1;
  return [a / l, b / l, c / l];
};
/** wrap(x,y,z) geeft [soort, hoek, straal, hoogte]: de steken lopen als kolommen om elk deel heen. */
function skin(f, lo, hi, h, wrap, stitch, eps = 0.12) {
  const { pos, idx } = nets(f, lo, hi, h),
    nor = [],
    uv = [],
    part = [],
    turn = [];
  const put = (i, over = 0) => {
    const x = pos[i * 3],
      y = pos[i * 3 + 1],
      z = pos[i * 3 + 2],
      [p, a, r, v] = wrap(x, y, z);
    uv.push(((a + over * 2 * Math.PI) * r) / stitch, v / (stitch * 0.766));
    part.push(p);
    turn.push(a);
  };
  for (let i = 0; i < pos.length / 3; i++) {
    nor.push(...grad(f, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], eps));
    put(i);
  }
  // waar de telling rond is, krijgt de laatste kolom een eigen randje
  const extra = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const A = [0, 1, 2].map((q) => turn[idx[t + q]]);
    if (Math.max(...A) - Math.min(...A) < Math.PI) continue;
    for (let q = 0; q < 3; q++)
      if (A[q] < 0) {
        const i = idx[t + q];
        if (!extra.has(i)) {
          extra.set(i, pos.length / 3);
          put(i, 1);
          pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
          nor.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
        }
        idx[t + q] = extra.get(i);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("part", new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  return g;
}

/** Hoogtekaart van een steek als kleur- en reliefplaatje. */
function stitchMaps(kind) {
  const w = 96,
    h = 72,
    raw = atob(STITCH[kind]),
    H = (x, y) => raw.charCodeAt(((y + h) % h) * w + ((x + w) % w)) / 255,
    col = new Uint8Array(w * h * 4),
    nrm = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((h - 1 - y) * w + x) * 4,
        v = Math.round(255 * clamp(0.6 + 0.44 * H(x, y), 0, 1)),
        a = (H(x + 1, y) - H(x - 1, y)) * 5,
        b = (H(x, y - 1) - H(x, y + 1)) * 5,
        l = Math.hypot(a, b, 1);
      col.set([v, v, v, 255], i);
      nrm.set([127 - (a / l) * 127, 127 - (b / l) * 127, 127 + 127 / l, 255], i);
    }
  return [col, nrm].map((d) => wrapTex(d, w, h));
}
function wrapTex(d, w, h) {
  const t = new THREE.DataTexture(d, w, h);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
/** Getwijnd garen: strengen die schuin om de draad lopen. */
function plyMaps() {
  const n = 96,
    vezel = Float32Array.from({ length: n * n }, () => 0),
    R = (
      (s) => () =>
        ((s = (s * 16807) % 2147483647) - 1) / 2147483646
    )(19);
  // vezels: dunne streepjes die met de streng meelopen
  for (let k = 0; k < 900; k++) {
    let x = R() * n,
      y = R() * n;
    const v = R() - 0.45,
      l = 8 + R() * 20;
    for (let i = 0; i < l; i++) {
      vezel[(((y + i * 0.8) | 0) % n) * n + ((((x - i * 0.8) | 0) + 4 * n) % n)] += v * 0.3;
    }
  }
  const H = (x, y) => Math.abs(Math.sin(((x + y) / n) * Math.PI)) ** 0.7 + vezel[((y + n) % n) * n + ((x + n) % n)] * 0.16,
    col = new Uint8Array(n * n * 4),
    nrm = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4,
        v = Math.round(255 * clamp(0.4 + 0.52 * H(x, y), 0, 1)),
        a = (H(x + 1, y) - H(x - 1, y)) * 5,
        l = Math.hypot(a, a, 1);
      col.set([v, v, v, 255], i);
      nrm.set([127 - (a / l) * 127, 127 - (a / l) * 127, 127 + 127 / l, 255], i);
    }
  return [col, nrm].map((d) => wrapTex(d, n, n));
}
/** Draad langs een lijn. Met `out` worden de punten van een bestaande draad verlegd. */
const RING = 6;
function thread(path, r, out, twist = 1.1) {
  const n = path.length,
    pos = out ? out.attributes.position.array : new Float32Array(n * (RING + 1) * 3),
    nor = out ? out.attributes.normal.array : new Float32Array(pos.length);
  let ax = 0.3,
    ay = 0.5,
    az = 0.8,
    L = 0;
  const uv = [],
    idx = [];
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)],
      b = path[Math.min(n - 1, i + 1)],
      c = path[i];
    let tx = b[0] - a[0],
      ty = b[1] - a[1],
      tz = b[2] - a[2],
      l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    const k = ax * tx + ay * ty + az * tz;
    ax -= k * tx;
    ay -= k * ty;
    az -= k * tz;
    l = Math.hypot(ax, ay, az) || 1;
    ax /= l;
    ay /= l;
    az /= l;
    const bx = ty * az - tz * ay,
      by = tz * ax - tx * az,
      bz = tx * ay - ty * ax,
      R = r * (i === 0 || i === n - 1 ? 0.3 : i === 1 || i === n - 2 ? 0.86 : 1);
    if (i) L += Math.hypot(c[0] - path[i - 1][0], c[1] - path[i - 1][1], c[2] - path[i - 1][2]);
    for (let q = 0; q <= RING; q++) {
      const w = (q / RING) * 2 * Math.PI,
        e = Math.cos(w),
        s = Math.sin(w),
        m = (i * (RING + 1) + q) * 3,
        x = ax * e + bx * s,
        y = ay * e + by * s,
        z = az * e + bz * s;
      nor[m] = x;
      nor[m + 1] = y;
      nor[m + 2] = z;
      pos[m] = c[0] + x * R;
      pos[m + 1] = c[1] + y * R;
      pos[m + 2] = c[2] + z * R;
      if (!out) {
        uv.push((q / RING) * 2, L / (r * twist * 3));
        if (i < n - 1 && q < RING) {
          const u = i * (RING + 1) + q,
            v = u + RING + 1;
          idx.push(u, u + 1, v + 1, u, v + 1, v);
        }
      }
    }
  }
  if (out) {
    out.attributes.position.needsUpdate = out.attributes.normal.needsUpdate = true;
    return out;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** Vloeiende lijn door een paar punten. */
function curve(P, n) {
  const o = [],
    m = P.length - 1,
    g = (i) => P[i] || (i < 0 ? P[0].map((v, k) => 2 * v - P[1][k]) : P[m].map((v, k) => 2 * v - P[m - 1][k]));
  for (let e = 0; e < n; e++) {
    const s = (e / (n - 1)) * m,
      i = Math.min(m - 1, s | 0),
      t = s - i,
      a = g(i - 1),
      b = g(i),
      c = g(i + 1),
      d = g(i + 2);
    o.push(
      b.map(
        (v, k) =>
          0.5 * (2 * v + (c[k] - a[k]) * t + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * t * t + (3 * v - a[k] - 3 * c[k] + d[k]) * t * t * t),
      ),
    );
  }
  return o;
}

/**
 * Stemmingen. lid: hoe dicht elk oog zit (links, rechts in beeld). arc: vorm van een dicht oog, 1 = lachend, -1 = slapend.
 * brow: hoogte binnen, midden, buiten per kant. mouth: vijf punten x,y. blush: blos. pose: draai, knik, kantel. wide: grote ogen.
 */
const MOODS = {
  blij: {
    lid: [0, 0],
    brow: [0.5, 1, 0.2, 0.5, 1, 0.2],
    mouth: [-2.9, 0.62, -1.6, -0.35, 0, -0.72, 1.6, -0.35, 2.9, 0.62],
    blush: 0.8,
    pose: [0, 0, 0.05],
  },
  trots: {
    lid: [1, 1],
    arc: 1,
    brow: [1.2, 1.8, 0.9, 1.2, 1.8, 0.9],
    mouth: [-3.5, 1, -2.1, -0.42, 0, -1, 2.1, -0.42, 3.5, 1],
    blush: 1.15,
    pose: [0, -0.12, -0.04],
  },
  knipoog: {
    lid: [1, 0],
    arc: 1,
    brow: [-0.2, 0.3, -0.2, 1.1, 1.6, 0.7],
    mouth: [-2.4, 0.15, -1, -0.4, 0.6, -0.52, 2, 0.05, 3.1, 0.95],
    blush: 0.95,
    pose: [0.08, 0, 0.13],
  },
  nieuwsgierig: {
    lid: [0, 0],
    brow: [0.2, 0.5, -0.1, 1, 1.6, 0.7],
    mouth: [-1.7, -0.05, -0.8, -0.26, 0.1, -0.24, 1, -0.02, 1.9, 0.42],
    blush: 0.5,
    wide: 0.06,
    pose: [0, 0.05, -0.13],
  },
  twijfel: {
    lid: [0.52, 0],
    brow: [-0.75, -0.35, -0.1, 1.3, 1.7, 0.5],
    mouth: [-2.1, -0.35, -1, 0.1, 0.1, -0.2, 1.2, 0.12, 2.2, -0.1],
    blush: 0.35,
    pose: [-0.12, 0.02, 0.1],
  },
  oeps: {
    lid: [0, 0],
    brow: [1.7, 0.95, -0.5, 1.7, 0.95, -0.5],
    mouth: [-1.9, -0.62, -0.9, -0.05, 0, 0.14, 0.9, -0.05, 1.9, -0.62],
    blush: 1,
    wide: 0.05,
    pose: [0.05, 0.13, 0.03],
  },
  verrast: {
    lid: [0, 0],
    brow: [1.7, 2.3, 1.3, 1.7, 2.3, 1.3],
    mouth: [-0.1, 0.42, -0.95, -0.3, 0, -1.1, 0.95, -0.3, 0.1, 0.42],
    blush: 0.7,
    wide: 0.2,
    pose: [0, -0.07, 0],
  },
  slaap: {
    lid: [1, 1],
    arc: -1,
    brow: [0.1, 0.3, -0.5, 0.1, 0.3, -0.5],
    mouth: [-1.5, 0.05, -0.8, -0.16, 0, -0.24, 0.8, -0.16, 1.5, 0.05],
    blush: 0.7,
    pose: [0.1, 0.3, 0.2],
  },
};
export const moods = Object.keys(MOODS);
const flat = (m) => [...m.lid, m.arc ?? -1, ...m.brow, ...m.mouth, m.blush, m.wide ?? 0, ...m.pose],
  LID = 0,
  ARC = 2,
  BROW = 3,
  MOUTH = 9,
  BLUSH = 19,
  WIDE = 20,
  POSE = 21;

const STEEK = 1.12, // breedte van een steek op het lijf
  DONS = 4; // laagjes haartjes op het garen
const WOOL = new THREE.Color().setRGB(0.6, 0.5, 0.4),
  ROEST = new THREE.Color().setRGB(0.42, 0.105, 0.04),
  EYE = [3.35, 166.3],
  NECK = [0, 155, -1.9];

export class Mate {
  constructor() {
    this.root = new THREE.Group();
    this.root.userData.id = "maatje";
    // botten: het lijf buigt ermee, hoofd, handen en voeten hangen eraan
    this.bones = [...Array(BONES)].map(() => {
      const b = new THREE.Bone();
      b.matrixAutoUpdate = false;
      this.root.add(b);
      return b;
    });
    this.skeleton = new THREE.Skeleton(
      this.bones,
      this.bones.map(() => new THREE.Matrix4()),
    );
    this.head = new THREE.Group();
    this.bones[CHEST].add(this.head);
    const inner = (this.inner = new THREE.Group()); // de punten van het hoofd zelf, met de hals als draaipunt
    inner.position.set(-NECK[0], -NECK[1], -NECK[2]);
    this.head.add(inner);
    this.size = 1.4;
    this.head.position.set(0, 151.2, -1);
    this.head.scale.setScalar(this.size);
    this.blush = { value: 0.8 };
    const [col, nrm] = stitchMaps("plain"),
      [rc, rn] = stitchMaps("rib"),
      [pc, pn] = plyMaps();
    this.wool = new THREE.MeshPhysicalMaterial({
      color: WOOL,
      map: col,
      normalMap: nrm,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.92,
      sheen: 0.5,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(0.32, 0.3, 0.27),
    });
    const paint = (s, laag) => {
      Object.assign(s.uniforms, {
        blush: this.blush,
        ribC: { value: rc },
        ribN: { value: rn },
        garen: { value: tile("wol", 384) },
        haren: { value: fibres() },
        laag,
      });
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute float part;\nvarying float vPart;\nvarying vec3 vP;\nuniform vec2 laag;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvPart = part;\nvP = position;\ntransformed += normal * laag.x * laag.y - vec3(0., .3, 0.) * laag.x * laag.y * laag.y;",
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform float blush; uniform vec2 laag; uniform sampler2D ribC, ribN, garen, haren; varying float vPart; varying vec3 vP; vec2 mUv;
float ruis(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float broekje() { return vPart < 2.5 && abs(vP.x) < 21.5 && vP.y > 72. && vP.y < 99. ? 1. : 0.; }
float boord() { return (vPart < .5 && vP.y > 146.) || (broekje() > .5 && vP.y > 95.) || (vPart > 1.5 && vPart < 2.5 && vP.y > 10. && vP.y < 17.4) ? 1. : 0.; }`,
        )
        .replace(
          "#include <map_fragment>",
          `// tussen arm en romp loopt de telling niet door: daar telt de plek zelf, als een ingezette naad
mUv = vPart > .01 && vPart < .99 ? vec2(vP.z, vP.y / .766) / ${STEEK.toFixed(2)} : vMapUv;
vec2 steek = floor(mUv);
float b = boord();
vec4 draad = texture2D(garen, mUv / vec2(4., 6.));
vec3 wol = diffuse * mix(vec3(draad.b * 1.62), texture2D(ribC, mUv).rgb * (.7 + .6 * draad.b), b);
if (vPart < .5) { vec2 q = vec2(steek.x + 2., floor(mUv.y - ${(131.5 / (STEEK * 0.766)).toFixed(1)}));
  float hart = q.y == 4. ? (q.x == 1. || q.x == 3. ? 1. : 0.) : q.y == 3. || q.y == 2. ? 1. : q.y == 1. ? (q.x > .5 && q.x < 3.5 ? 1. : 0.) : q.y == 0. ? (q.x == 2. ? 1. : 0.) : 0.;
  if (q.x < 0. || q.x > 4. || vP.z < 0.) hart = 0.;
  wol = mix(wol, wol * vec3(.72, .2, .1), hart); }
if (vPart > 1.5 && vPart < 2.5 && vP.y < 17.6) { bool streep = (vP.y > 12.2 && vP.y < 13.9) || (vP.y > 14.9 && vP.y < 16.4);
  wol *= streep ? vec3(.72, .2, .1) : vec3(.27, .1, .24); }
if (broekje() > .5) wol *= vP.y < 74.2 || (vP.y > 95. && vP.y < 96.8) ? vec3(.72, .2, .1) : vec3(.27, .1, .24);
if (vPart > 2.5) wol = mix(wol, wol * vec3(.5, .15, .07), smoothstep(3.2, 3.8, vPart));
if (vPart > 2.5 && vP.z > 0.) { vec2 k = vec2((abs(vP.x) - 4.9) / 1.75, (vP.y - 162.2) / 1.45); wol = mix(wol, wol * vec3(1.05, .5, .42), clamp(exp(-dot(k, k)) * blush, 0., 1.)); }
vec2 stap = fwidth(mUv);
float ver = smoothstep(.02, .12, max(stap.x, stap.y));
diffuseColor.rgb = wol * (1. + (.12 * ruis(steek) - .06) * (1. - smoothstep(.08, .3, max(stap.x, stap.y))));
if (laag.y > 0.) {
  // haartjes: hoe hoger, hoe minder er nog staan. Van ver smelten ze samen tot een zachte rand
  vec4 g = texture2D(haren, mUv * .11);
  vec4 h = texture2D(haren, mUv * vec2(.47, .36) + (g.gb - .5) * .16 * laag.y);
  float lang = h.r * (.45 + .85 * h.g);
  diffuseColor.a = mix(smoothstep(laag.y - .02, laag.y + .16, lang) * .85, .42 * (1. - laag.y), ver);
  if (diffuseColor.a < .02) discard;
  diffuseColor.rgb *= 1. + .3 * laag.y;
}`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          "vec2 mapG = texture2D(garen, mUv / vec2(4., 6.)).rg * 2. - 1.;\nvec3 mapN = mix(vec3(mapG, .8), texture2D(ribN, mUv).xyz * 2. - 1., boord());\nmapN.xy *= normalScale;\nnormal = normalize(tbn * mapN);",
        );
    };
    this.wool.onBeforeCompile = (s) => paint(s, { value: new THREE.Vector2() });
    this.paint = paint;
    const yarn = (c, k = {}) =>
      new THREE.MeshPhysicalMaterial({
        color: c,
        map: pc,
        normalMap: pn,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughness: 0.85,
        sheen: 0.4,
        sheenRoughness: 0.5,
        sheenColor: new THREE.Color(c).multiplyScalar(0.7),
        ...k,
      });
    this.mats = {
      hair: yarn(ROEST),
      brow: yarn(ROEST.clone().multiplyScalar(0.8)),
      mouth: yarn(new THREE.Color().setRGB(0.5, 0.075, 0.07)),
      line: yarn(new THREE.Color().setRGB(0.05, 0.025, 0.02)),
    };
    const mesh = (g, m, to = inner) => {
      const q = new THREE.Mesh(g, m);
      q.castShadow = q.receiveShadow = true;
      to.add(q);
      return q;
    };
    this.mesh = mesh;
    const face = skin(
      head,
      [-9.2, 151.5, -12],
      [9.2, 179.5, 12.6],
      0.56,
      (x, y, z) => [y > 157 && y > hairline(x, z) + 0.7 ? 4 : 3, Math.atan2(x, z + 0.4), 7.4, y],
      0.98,
    );
    this.fluff(mesh(face, this.wool), 0.2);
    this.hair(face);
    this.front();
    // handen en voeten, links is het spiegelbeeld van rechts
    const wrist = (x, y, z) => [1, Math.atan2(z - 1.6, x - 28.6), 2.6, y],
      leg = (x, y, z) => [2, y > 6 ? Math.atan2(x - 9.4, z + 1.7) : (x - 10) / 4, 4, y > 6 ? y : 6 - z];
    const H = skin(hand, [23, 68, -5], [34, 100.5, 13], 0.62, wrist, 0.8),
      A = skin(ankle, [4, 0.4, -7], [15, 18, 5], 0.8, leg, 1.1),
      B = skin(foot, [4, -0.8, -8], [15.4, 18, 16.5], 0.8, leg, 1.1);
    this.hands = [];
    this.feet = [];
    this.ankles = [];
    for (const s of [1, -1]) {
      const pair = (g, to) => {
        const o = new THREE.Group();
        o.scale.x = s;
        const m = this.fluff(mesh(g, this.wool, o), 0.16);
        this.bones[(g === H ? FORE : FOOT) + (s < 0 ? 1 : 0)].add(o);
        to.push(o);
        return m;
      };
      pair(H, this.hands).position.set(-28.7, -88, -1.6);
      pair(A, this.ankles);
      pair(B, this.feet);
    }
    this.now = flat(MOODS.blij);
    this.speed = this.now.map(() => 0);
    this.goal = this.now.slice();
    this.mood = this.calm = "blij";
    this.turn = [0, 0, 0];
    this.look = [0, 0];
    this.gaze = [0, 0];
    this.t = 0;
    this.blink = 2;
    this.shut = 0;
    this.until = 0;
    this.quiet = 0;
    this.shape();
  }
  /** Dons: dezelfde vorm een paar keer over zichzelf heen, elke keer iets verder van de huid en met minder haartjes. */
  fluff(q, long) {
    const M = (this.dons ??= new Map());
    for (let i = 1; i <= DONS; i++) {
      const k = `${long}/${i}`;
      if (!M.has(k)) {
        const m = this.wool.clone();
        Object.assign(m, { transparent: true, depthWrite: false });
        m.onBeforeCompile = (s) => this.paint(s, { value: new THREE.Vector2(long, i / DONS) });
        m.customProgramCacheKey = () => "dons";
        M.set(k, m);
      }
      const c = q.isSkinnedMesh ? new THREE.SkinnedMesh(q.geometry, M.get(k)) : new THREE.Mesh(q.geometry, M.get(k));
      if (q.isSkinnedMesh) c.bind(q.skeleton, q.bindMatrix);
      c.frustumCulled = q.frustumCulled;
      c.receiveShadow = true;
      c.raycast = () => {};
      c.renderOrder = i;
      q.add(c);
      (this.hairs ??= []).push([c, i]);
    }
    return q;
  }
  /** Van veraf smelten de haartjes samen: dan is één laagje genoeg. fine: hoeveel centimeter er in een beeldpunt past. */
  near(fine) {
    const far = fine > 0.16;
    if (far === this.far) return;
    this.far = far;
    for (const [c, i] of this.hairs || []) c.visible = !far || i === 2;
  }
  /** Punt op het gezicht, d centimeter ervoor. */
  on(x, y, d = 0) {
    let z = 13;
    while (z > -4 && head(x, y, z) > 0) z -= Math.max(0.04, head(x, y, z) * 0.7);
    const n = grad(head, x, y, z);
    return [x + n[0] * d, y + n[1] * d, z + n[2] * d];
  }
  /** Krullen van garen: lusjes die op het hoofd staan, van laag naar hoog, zodat een muts er een deel van kan bedekken. */
  hair(face) {
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646,
      between = (a, b) => a + (b - a) * rnd(),
      p = face.attributes.position,
      n = face.attributes.normal,
      order = [...Array(p.count).keys()];
    for (let i = order.length - 1; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      [order[i], order[j]] = [order[j], order[i]];
    }
    const roots = [];
    for (const i of order) {
      const q = [p.getX(i), p.getY(i), p.getZ(i)];
      if (q[1] < 157 || q[1] < hairline(q[0], q[2])) continue;
      if (roots.some((r) => (r.q[0] - q[0]) ** 2 + (r.q[1] - q[1]) ** 2 + (r.q[2] - q[2]) ** 2 < 1.2 ** 2)) continue;
      roots.push({ q, n: [n.getX(i), n.getY(i), n.getZ(i)] });
    }
    // laag eerst; naar achteren telt een krul als lager, want een muts zit achter dieper
    roots.sort((a, b) => a.q[1] - a.q[2] * 0.41 - (b.q[1] - b.q[2] * 0.41));
    const G = [];
    this.tops = [];
    for (const { q, n } of roots) {
      const v = new THREE.Vector3(...n),
        t = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(v).normalize(),
        b = new THREE.Vector3().crossVectors(v, t),
        top = clamp((q[1] - 166) / 10, 0, 1),
        r = between(0.66, 1.05) * (1 + 0.18 * top),
        turns = between(1.3, 2.1),
        m = Math.round(12 * turns),
        w = between(0.6, 1.3) * 0.64,
        path = [];
      for (let i = 0; i < m; i++) {
        const g = i / (m - 1),
          a = (-0.5 + 2 * turns * g) * Math.PI,
          up = r * (1 + Math.sin(a)) + 0.12 + g * (0.5 + 0.7 * top),
          sd = r * Math.cos(a),
          dr = (g * 2 - 1) * w;
        path.push([
          q[0] + v.x * up + t.x * sd + b.x * dr,
          q[1] + v.y * up + t.y * sd + b.y * dr - g * 0.35 * (1 - top),
          q[2] + v.z * up + t.z * sd + b.z * dr,
        ]);
      }
      G.push(thread(path, 0.33));
      this.tops.push(q[1] - q[2] * 0.41);
    }
    let nv = 0,
      ni = 0;
    for (const g of G) {
      nv += g.attributes.position.count;
      ni += g.index.count;
    }
    const out = new THREE.BufferGeometry(),
      pos = new Float32Array(nv * 3),
      nor = new Float32Array(nv * 3),
      uv = new Float32Array(nv * 2),
      idx = new Uint32Array(ni);
    this.ends = [];
    let a = 0,
      b = 0;
    for (const g of G) {
      pos.set(g.attributes.position.array, a * 3);
      nor.set(g.attributes.normal.array, a * 3);
      uv.set(g.attributes.uv.array, a * 2);
      for (let i = 0; i < g.index.count; i++) idx[b + i] = g.index.array[i] + a;
      a += g.attributes.position.count;
      b += g.index.count;
      this.ends.push(b);
    }
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    this.curls = this.mesh(out, this.mats.hair);
  }
  /** Ogen, wenkbrauwen en mond klaarzetten. */
  front() {
    const bead = new THREE.SphereGeometry(1, 28, 20),
      cover = new THREE.SphereGeometry(1.09, 28, 12, 0, 2 * Math.PI, 0, Math.PI / 2),
      black = new THREE.MeshPhysicalMaterial({ color: 0x0b0807, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 }),
      spark = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      lid = this.wool.clone();
    lid.map = lid.normalMap = null;
    lid.onBeforeCompile = () => {};
    lid.customProgramCacheKey = () => "lid";
    lid.color = WOOL.clone().multiplyScalar(0.72);
    this.eyes = [-1, 1].map((s) => {
      const g = new THREE.Group(),
        x = s * EYE[0];
      g.rotation.y = Math.atan2(x, 14) * 0.9;
      g.scale.set(1.12, 1.28, 0.66);
      this.mesh(bead, black, g).castShadow = false;
      const hi = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), spark);
      hi.position.set(-0.34, 0.42, 0.86);
      hi.scale.set(1, 1, 0.5);
      g.add(hi);
      const L = this.mesh(cover, lid, g);
      L.castShadow = false;
      const rim = this.mesh(new THREE.TorusGeometry(1.09, 0.1, 6, 28), this.mats.line, L);
      rim.rotation.x = Math.PI / 2;
      this.inner.add(g);
      return { g, L, hi, x };
    });
    const line = (n, r, m) => {
      const g = thread(
        Array.from({ length: n }, (_, i) => [i * 0.1, 160, 9]),
        r,
      );
      const q = this.mesh(g, m);
      q.frustumCulled = false;
      q.userData = { n, r };
      return q;
    };
    this.arcs = [0, 1].map(() => line(14, 0.24, this.mats.line));
    this.brows = [0, 1].map(() => line(16, 0.42, this.mats.brow));
    this.mouth = line(22, 0.31, this.mats.mouth);
    this.dimples = [0, 1].map(() => line(7, 0.2, this.mats.mouth));
  }
  /** Zet alle draden en kralen waar de stemming ze wil hebben. */
  shape() {
    const m = this.now,
      move = (q, P) => thread(curve(P, q.userData.n), q.userData.r, q.geometry);
    this.blush.value = m[BLUSH];
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1,
        shut = Math.max(m[LID + i], this.shut),
        E = this.eyes[i],
        closed = shut > 0.9;
      E.g.visible = !closed;
      this.arcs[i].visible = closed;
      if (closed) {
        const k = this.shut > 0.9 && m[LID + i] < 0.5 ? -1 : m[ARC],
          up = 0.25 + 0.7 * k,
          w = 1.42 + 0.08 * k,
          y0 = EYE[1] - 0.3 - 0.15 * k;
        move(
          this.arcs[i],
          [-1, -0.55, 0, 0.55, 1].map((q) => this.on(E.x + q * w, y0 + up * (1 - q * q), 0.12)),
        );
      } else {
        const p = this.on(E.x + this.gaze[0] * 0.45, EYE[1] + this.gaze[1] * 0.4, 0.1),
          k = 1 + m[WIDE];
        E.g.position.set(...p);
        E.g.scale.set(1.12 * k, 1.28 * k, 0.66);
        E.L.visible = shut > 0.06;
        E.hi.visible = shut < 0.35;
        E.L.rotation.x = lerp(-1.1, 1.35, shut);
      }
      const b = m.slice(BROW + i * 3, BROW + i * 3 + 3);
      move(this.brows[i], [
        this.on(s * 1.75, 169 + b[0], 0.16),
        this.on(s * 3.2, 169.35 + b[1], 0.2),
        this.on(s * 4.5, 169.05 + (b[1] + b[2]) / 2, 0.2),
        this.on(s * 5.45, 168.35 + b[2], 0.14),
      ]);
      const q = MOUTH + (i ? 8 : 0),
        x = m[q],
        y = m[q + 1],
        grin = clamp((Math.abs(x) - 2.5) * 2.5, 0, 1) * clamp(y * 3, 0, 1);
      this.dimples[i].visible = grin > 0.1;
      if (grin > 0.1)
        move(this.dimples[i], [
          this.on(x - s * 0.13, 159 + y + 0.42 * grin, 0.08),
          this.on(x + s * 0.18, 159 + y + 0.02, 0.12),
          this.on(x + s * 0.05, 159 + y - 0.42 * grin, 0.08),
        ]);
    }
    move(
      this.mouth,
      [0, 1, 2, 3, 4].map((i) => this.on(m[MOUTH + i * 2], 159 + m[MOUTH + i * 2 + 1], 0.12)),
    );
  }
  /** Stemming tonen. Met `sec` even, daarna terug naar de rustige stemming. */
  feel(name, sec = 0) {
    if (!MOODS[name]) return;
    if (!sec) this.calm = name;
    this.until = sec ? this.t + sec : 0;
    this.mood = name;
    this.goal = flat(MOODS[name]);
    this.quiet = 0;
  }
  /** Kijk even ergens heen: opzij en omlaag, in radialen. */
  glance(x, y, sec = 1.4) {
    this.peek = [x, y, this.t + sec];
  }
  /** Even aangetikt. */
  poke() {
    this.pokes = this.t - (this.poked ?? -9) < 2.5 ? this.pokes + 1 : 0;
    this.poked = this.t;
    this.feel(["knipoog", "trots", "verrast", "knipoog"][Math.min(3, this.pokes)], 1.8);
    this.nod = 1;
  }
  /** Laat het lijf aansluiten op de kleren. field: lichaam zonder stof, body: de houding, cuffs: waar een lange mouw eindigt en heen wijst. */
  fit(field, body, { cuffs, shoes = false, rig } = {}) {
    if (this.trunk) {
      this.trunk.geometry.dispose();
      this.trunk.removeFromParent();
    }
    const { h, o, n, d } = field,
      [nx, ny] = n,
      at = (x, y, z) => {
        const a = clamp((x - o[0]) / h, 0, n[0] - 1.001),
          b = clamp((y - o[1]) / h, 0, n[1] - 1.001),
          c = clamp((z - o[2]) / h, 0, n[2] - 1.001),
          i = a | 0,
          j = b | 0,
          k = c | 0,
          u = a - i,
          v = b - j,
          w = c - k,
          q = i + nx * (j + ny * k),
          L = nx * ny;
        return lerp(
          lerp(lerp(d[q], d[q + 1], u), lerp(d[q + nx], d[q + nx + 1], u), v),
          lerp(lerp(d[q + L], d[q + L + 1], u), lerp(d[q + L + nx], d[q + L + nx + 1], u), v),
          w,
        );
      },
      // onder de kleren iets smaller, zodat er niets doorheen steekt; hals, onderarmen en benen houden hun maat
      slim = (x, y) => {
        const a = clamp((24 - Math.abs(x)) / 6, 0, 1),
          b = clamp((y - 80) / 8, 0, 1) * clamp((143 - y) / 5, 0, 1);
        // een arm in een lange mouw is smaller dan een blote arm
        return 0.35 + 1.05 * a * b + (cuffs?.[x < 0 ? 1 : 0] ? 0.9 * (1 - a) * clamp((y - 60) / 20, 0, 1) : 0);
      },
      el = body.point(1, 28),
      fd = body.dir(1, 54),
      // de onderarm stopt bij de pols, daar zit de hand
      pols = (x, y, z) =>
        Math.abs(x) > 19 && y < el[1] ? (Math.abs(x) - el[0]) * fd[0] + (y - el[1]) * fd[1] + (z - el[2]) * fd[2] - 26 : -9,
      // stof valt mooi over een gevulde oksel, maar het maatje zelf heeft er een gewone: anders spant er een vlies als de arm omhoog gaat
      naked = (x, y, z) => {
        const q = at(x, y, z),
          a = Math.abs(x),
          t = a > 10 && a < 30 && y > 90 && q < 6 ? clamp((133 - y) / 6, 0, 1) : 0;
        return t ? lerp(q, bodyDist([x, y, z], field.body.parts, field.body.kT, false, 2.5), t) : q;
      },
      f = (x, y, z) =>
        Math.max(smin(naked(x, y, z) + slim(x, y), cap(x, y, z, [0, 144, -1.4], [0, 160.5, -1.2], 5.4, 5), 1.5), pols(x, y, z)),
      sh = body.point(1, 0),
      wr = body.point(1, 54);
    const wrap = (px, y, z) => {
      const x = Math.abs(px),
        s = px < 0 ? -1 : 1;
      if (y < 84 && x < 21) return [2, s * Math.atan2(x - 9.1, z + 0.5), 5.6, y];
      const seg = (a, b) => {
          const e = b.map((v, i) => v - a[i]),
            l = Math.hypot(...e),
            t = clamp(((x - a[0]) * e[0] + (y - a[1]) * e[1] + (z - a[2]) * e[2]) / (l * l), 0, 1);
          return [t * l, x - a[0] - t * e[0], y - a[1] - t * e[1], z - a[2] - t * e[2]];
        },
        A = seg(sh, el),
        B = seg(el, wr),
        near = Math.hypot(A[1], A[2], A[3]) < Math.hypot(B[1], B[2], B[3]) ? A : [B[0] + 28, B[1], B[2], B[3]];
      if (x > 18.5 && Math.hypot(near[1], near[2], near[3]) < 9) return [1, s * Math.atan2(near[1], near[3]), 3.7, -near[0]];
      return [0, Math.atan2(px, z + 1), lerp(14.5, 5.6, clamp((y - 126) / 20, 0, 1)), y];
    };
    const lijf = skin(f, [-62, 8, -16], [62, 162, 16], 1.9, wrap, STEEK, 0.8),
      tied = rig.bind(lijf.attributes.position.array, null, true, true);
    lijf.setAttribute("skinIndex", new THREE.BufferAttribute(tied.id, 4));
    lijf.setAttribute("skinWeight", new THREE.BufferAttribute(tied.wt, 4));
    this.trunk = new THREE.SkinnedMesh(lijf, this.wool);
    this.trunk.castShadow = this.trunk.receiveShadow = true;
    this.trunk.frustumCulled = false;
    this.root.add(this.trunk);
    this.trunk.bind(this.skeleton, new THREE.Matrix4());
    this.fluff(this.trunk, 0.22);
    this.pose(rig);
    // handen aan het eind van de arm, vingers in de richting van de onderarm
    const from = new THREE.Vector3(4.8, -25, 3.6).normalize();
    this.hands.forEach((g, i) => {
      const s = i ? -1 : 1,
        c = cuffs?.[i],
        p = c?.at ?? body.point(1, 54),
        u = c?.to ?? body.dir(1, 54);
      g.position.set(p[0] * s, p[1], p[2]);
      g.children[0].quaternion.setFromUnitVectors(from, new THREE.Vector3(...u).normalize());
      const off = new THREE.Vector3(-28.7, -88, -1.6).applyQuaternion(g.children[0].quaternion);
      g.children[0].position.copy(off);
    });
    this.feet.forEach((g) => (g.visible = !shoes));
    this.ankles.forEach((g) => (g.visible = shoes));
  }
  /** Neem de houding van het skelet over. */
  pose(rig) {
    this.bones.forEach((b, i) => {
      b.matrix.set(...rig.m[i], 0, 0, 0, 1);
      b.matrixWorldNeedsUpdate = true;
    });
  }
  /** Muts op: hij hangt aan het hoofd en bedekt de krullen erboven. g: de muts zelf, met zijn midden in de oorsprong. */
  hat(g, puff) {
    const n = this.tops.length;
    if (!g) {
      this.curls.geometry.setDrawRange(0, Infinity);
      return;
    }
    const y = puff.pos.filter((_, i) => i % 3 === 1),
      lo = y.reduce((a, b) => Math.min(a, b), 1e9),
      wide = puff.size[0],
      k = 21.4 / wide,
      brim = 167.6;
    g.scale.set(k, k, k * 1.14);
    g.rotation.x = -0.39;
    g.position.set(0, brim - lo * k, -1.5);
    this.inner.add(g);
    let i = 0;
    while (i < n && this.tops[i] < brim + 0.9) i++;
    this.curls.geometry.setDrawRange(0, i ? this.ends[i - 1] : 0);
  }
  /** Eén stap. yaw: waar de camera staat. Geeft terug of er iets te tekenen valt. */
  step(dt, yaw) {
    this.t += dt;
    this.quiet += dt;
    if (this.until && this.t > this.until) this.feel(this.calm);
    let moved = 0;
    const g = this.goal,
      m = this.now,
      v = this.speed;
    for (let i = 0; i < m.length; i++) {
      const d = g[i] - m[i];
      if (Math.abs(d) < 0.002 && Math.abs(v[i]) < 0.01) {
        m[i] = g[i];
        v[i] = 0;
        continue;
      }
      if (i < ARC || i === ARC) {
        m[i] += d * (1 - Math.exp(-dt * 16));
        moved = 1;
        continue;
      }
      v[i] += (d * 170 - v[i] * 19) * dt;
      m[i] += v[i] * dt;
      moved = 1;
    }
    // knipperen
    this.blink -= dt;
    if (this.blink < 0) {
      const t = -this.blink / 0.17;
      this.shut = t < 1 ? Math.sin(Math.min(1, t) * Math.PI) ** 0.6 : 0;
      if (t >= 1) this.blink = 2.4 + Math.random() * 3.8;
      moved = 1;
    }
    // het hoofd volgt je zover een nek dat kan; loop je achterlangs, dan kijkt het weer recht vooruit
    let a = yaw - Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI;
    const see = Math.abs(a) < 2 ? clamp(a, -1, 1) * 0.72 : 0;
    let px = see,
      py = 0,
      gx = clamp(a * 0.4, -0.5, 0.5),
      gy = 0;
    if (Math.abs(a) >= 2) gx = 0;
    if (this.peek) {
      if (this.t > this.peek[2]) this.peek = null;
      else {
        px = this.peek[0];
        py = this.peek[1];
        gx = clamp(px * 2, -1, 1);
        gy = clamp(-py * 2.4, -1, 1);
      }
    }
    const sleep = this.mood === "slaap",
      k = 1 - Math.exp(-dt * (sleep ? 1.6 : 5));
    if (sleep) px *= 0.3;
    if (this.nod) this.nod = Math.max(0, this.nod - dt * 1.7);
    const want = [px, py, 0],
      swing = this.nod ? Math.sin((1 - this.nod) * 12) * this.nod * 0.1 : 0,
      calm = sleep ? 0 : 1;
    for (let i = 0; i < 2; i++) {
      const d = want[i] - this.look[i];
      if (Math.abs(d) > 0.002) {
        this.look[i] += d * k;
        moved = 1;
      }
      const e = (i ? gy : gx) - this.gaze[i];
      if (Math.abs(e) > 0.01) {
        this.gaze[i] += e * (1 - Math.exp(-dt * 12));
        moved = 1;
      }
    }
    if (swing) moved = 1;
    const life = calm * Math.sin(this.t * 1.3) * 0.012;
    this.head.rotation.set(this.look[1] + m[POSE + 1] + swing + life, this.look[0] + m[POSE] * calm, m[POSE + 2], "YXZ");
    if (moved) this.shape();
    return !!moved;
  }
  /** Direct in de eindstand, voor stilstaande plaatjes. */
  settle(yaw = 0) {
    this.now = this.goal.slice();
    this.speed.fill(0);
    this.blink = 9;
    this.shut = 0;
    for (let i = 0; i < 40; i++) this.step(0.05, yaw);
    this.shape();
  }
}
