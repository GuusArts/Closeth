import * as THREE from "three";
import { bend, KIND, LAGEN, material, shadow, tint } from "./stof.js";
import { probe } from "./live.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** Normalen per stofpunt, over alle panelen samen zodat naden niet zichtbaar knikken. */
export function normals(cloth) {
  const { pos, panels } = cloth,
    N = new Float32Array(pos.length);
  for (const P of panels) {
    const I = P.ids;
    for (let i = 0; i < I.length - 1; i++)
      for (let j = 0; j < I[0].length - 1; j++) {
        const a = I[i][j] * 3,
          b = I[i + 1][j] * 3,
          c = I[i + 1][j + 1] * 3,
          d = I[i][j + 1] * 3;
        const ux = pos[c] - pos[a],
          uy = pos[c + 1] - pos[a + 1],
          uz = pos[c + 2] - pos[a + 2],
          vx = pos[d] - pos[b],
          vy = pos[d + 1] - pos[b + 1],
          vz = pos[d + 2] - pos[b + 2];
        const x = (uy * vz - uz * vy) * P.o,
          y = (uz * vx - ux * vz) * P.o,
          z = (ux * vy - uy * vx) * P.o;
        for (const q of [a, b, c, d]) {
          N[q] += x;
          N[q + 1] += y;
          N[q + 2] += z;
        }
      }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}
function up2(G, f) {
  // rooster twee keer zo fijn, vloeiend
  const nu = G.length,
    nv = G[0].length,
    k = G[0][0].length,
    ex = (a, b) => a.map((v, i) => 2 * v - b[i]);
  const line = (L) => {
    const o = [];
    for (let i = 0; i < L.length; i++) {
      o.push(L[i]);
      if (i < L.length - 1) {
        const a = L[i - 1] || ex(L[i], L[i + 1]),
          d = L[i + 2] || ex(L[i + 1], L[i]);
        o.push(L[i].map((_, q) => cr(a[q], L[i][q], L[i + 1][q], d[q], 0.5)));
      }
    }
    return o;
  };
  const A = G.map(line),
    out = [];
  for (let j = 0; j < A[0].length; j++) out.push(line(A.map((c) => c[j])));
  return out[0].map((_, i) => out.map((r) => r[i]));
}
/** Bij welk vakje van de kooi hoort elk fijn stofpunt? Per paneelpunt [vier hoeken, plaats in het vakje]. */
function cages(cloth) {
  const by = new Map(),
    of = (P, i, j) => {
      const I = P.ids,
        a = Math.min(i >> 1, (I.length - 3) >> 1) * 2,
        b = Math.min(j >> 1, (I[0].length - 3) >> 1) * 2;
      return [I[a][b], I[a + 2][b], I[a][b + 2], I[a + 2][b + 2], (i - a) / 2, (j - b) / 2];
    };
  if (cloth.coarse) for (const P of cloth.panels) P.ids.forEach((c, i) => c.forEach((v, j) => by.has(v) || by.set(v, of(P, i, j))));
  return { of, by };
}
/** Hoeveel licht komt er bij elk stofpunt? Diep in een plooi of onder een laag minder. field: lichaam met alle lagen erop. */
export function shade(cloth, field) {
  const p = cloth.pos,
    N = normals(cloth),
    n = p.length / 3,
    out = new Float32Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    let dark = 0;
    for (const [s, w] of [
      [1.6, 0.3],
      [3, 0.34],
      [5.5, 0.3],
      [9, 0.22],
    ]) {
      const d = probe(field, p[k] + N[k] * s, p[k + 1] + N[k + 1] * s, p[k + 2] + N[k + 2] * s);
      dark += w * Math.max(0, Math.min(1.15, (s - 0.9 - d) / s));
    }
    out[i] = 1 - Math.min(0.74, dark * 0.95);
  }
  // plooien: ligt een punt lager dan zijn buren, dan valt er minder licht in
  const hol = new Float32Array(n),
    c = new Uint8Array(n);
  for (const { ids: I } of cloth.panels) {
    const a = I.length - 1,
      b = I[0].length - 1;
    for (let i = 0; i <= a; i++)
      for (let j = 0; j <= b; j++) {
        const v = I[i][j] * 3;
        let h = 0;
        for (const r of [2, 5]) {
          const q = [
            [Math.max(0, i - r), j],
            [Math.min(a, i + r), j],
            [i, Math.max(0, j - r)],
            [i, Math.min(b, j + r)],
          ].map(([x, y]) => I[x][y] * 3);
          if (i < r || j < r || i > a - r || j > b - r) continue;
          let s = 0;
          for (let e = 0; e < 3; e++) s += N[v + e] * ((p[q[0] + e] + p[q[1] + e] + p[q[2] + e] + p[q[3] + e]) / 4 - p[v + e]);
          h += s / r;
        }
        hol[I[i][j]] += h;
        c[I[i][j]]++;
      }
  }
  for (let i = 0; i < n; i++) if (c[i]) out[i] *= Math.max(0.45, Math.min(1.12, 1 - (hol[i] / c[i]) * 2.6));
  return out;
}
/** Afstand tot de dichtstbijzijnde open rand en de plaats langs die rand, in cm: daar komt de zoom. */
function edges(P, px) {
  const U = P.uv,
    a = U.length,
    b = U[0].length,
    out = [...Array(a)].map(() => [...Array(b)].map(() => [99, 0])),
    far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) * px;
  for (const [ax, at, from, to] of P.open || []) {
    let along = 0;
    for (let q = from; q <= to; q++) {
      const g = (k) => (ax === "j" ? [q, k] : [k, q]),
        m = ax === "j" ? b : a,
        s = at === 0 ? 1 : -1,
        A = g(at);
      if (q > from) {
        const B = ax === "j" ? [q - 1, at] : [at, q - 1];
        along += far(U[A[0]][A[1]], U[B[0]][B[1]]);
      }
      let d = 0;
      for (let k = at; k >= 0 && k < m && d < 8; k += s) {
        const [i, j] = g(k);
        if (k !== at) d += far(U[i][j], U[g(k - s)[0]][g(k - s)[1]]);
        if (d < out[i][j][0]) out[i][j] = [d, along];
      }
    }
  }
  return out;
}
/** Bijhouden bij welk vakje van de kooi elk tekenpunt hoort. */
class Tied {
  constructor(live) {
    this.live = live;
    this.k = [];
    this.d = [];
    this.b = [];
    this.m = [];
  }
  put(c) {
    if (!this.live) return;
    const { p0, n0 } = this.live,
      [q, r, s, t, u, v] = c,
      w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
    this.k.push(q, r, s, t);
    this.d.push(u, v);
    for (const [A, o] of [
      [p0, this.b],
      [n0, this.m],
    ])
      for (let e = 0; e < 3; e++) o.push(A[q * 3 + e] * w[0] + A[r * 3 + e] * w[1] + A[s * 3 + e] * w[2] + A[t * 3 + e] * w[3]);
  }
  on(g) {
    if (!this.live) return g;
    g.setAttribute("kooi", new THREE.Float32BufferAttribute(this.k, 4));
    g.setAttribute("deel", new THREE.Float32BufferAttribute(this.d, 2));
    g.setAttribute("basis", new THREE.Float32BufferAttribute(this.b, 3));
    g.setAttribute("basisN", new THREE.Float32BufferAttribute(this.m, 3));
    return g;
  }
}
/** Tekenwerk van een stuk: buitenkant voor en achter, binnenkant en omgeslagen randen. */
export function geometry(cloth, size, thick, { live, ao, gone } = {}) {
  const N = normals(cloth),
    p = cloth.pos,
    z = cloth.coarse ? 1 : 2, // fijn geweven stof is al fijn genoeg om te tekenen
    cage = cages(cloth),
    out = { front: [], back: [], in: [], rim: [] };
  for (const P of cloth.panels) {
    const R = edges(P, cloth.px ?? 0.1);
    let G = P.ids.map((c, i) =>
      c.map((v, j) => [
        p[v * 3],
        p[v * 3 + 1],
        p[v * 3 + 2],
        N[v * 3],
        N[v * 3 + 1],
        N[v * 3 + 2],
        P.uv[i][j][0] / size[0],
        1 - P.uv[i][j][1] / size[1],
        ao ? ao[v] : 1,
        ...R[i][j],
      ]),
    );
    if (z > 1) G = up2(G);
    const nu = G.length,
      nv = G[0].length,
      make = (s) => {
        const pos = new Float32Array(nu * nv * 3),
          nor = new Float32Array(nu * nv * 3),
          uv = new Float32Array(nu * nv * 2),
          lit = new Float32Array(nu * nv),
          rand = new Float32Array(nu * nv * 2),
          tie = new Tied(live),
          idx = [];
        for (let i = 0; i < nu; i++)
          for (let j = 0; j < nv; j++) {
            const g = G[i][j],
              k = i * nv + j,
              l = Math.hypot(g[3], g[4], g[5]) || 1;
            for (let c = 0; c < 3; c++) {
              pos[k * 3 + c] = g[c] + (((g[3 + c] / l) * thick) / 2) * s;
              nor[k * 3 + c] = (g[3 + c] / l) * s;
            }
            uv[k * 2] = g[6];
            uv[k * 2 + 1] = g[7];
            // binnenin is het donker, behalve vlak bij de rand
            lit[k] = s > 0 ? g[8] : 0.16 + 0.5 * Math.exp(-g[9] / 3);
            rand[k * 2] = s > 0 ? g[9] : 99;
            rand[k * 2 + 1] = g[10];
            if (live) tie.put(cage.of(P, i, j));
            if (i < nu - 1 && j < nv - 1 && !(gone && [0, 1, 2, 3].every((q) => gone[P.ids[i + (q & 1)][j + (q >> 1)]]))) {
              const a = k,
                b = k + nv,
                c = k + nv + 1,
                d = k + 1;
              if (P.o * s > 0) idx.push(a, b, c, a, c, d);
              else idx.push(a, c, b, a, d, c);
            }
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
        g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        g.setAttribute("ao", new THREE.BufferAttribute(lit, 1));
        g.setAttribute("boord", new THREE.BufferAttribute(rand, 2));
        g.setIndex(idx);
        return tie.on(g);
      };
    const photo = P.face > 0 || P.name.startsWith("mouw");
    out[photo ? "front" : "back"].push(make(1));
    out.in.push(make(-1));
    // omgeslagen rand bij hals, zoom, boord: dubbele stof, dus iets dikker dan de rest
    for (const [ax, at, from, to] of P.open || []) {
      const L = [],
        C = [];
      for (let q = from * z; q <= to * z; q++) {
        const [i, j] = ax === "j" ? [q, at * z] : [at * z, q];
        L.push(G[i][j]);
        C.push([i, j]);
      }
      const S = 6,
        pos = [],
        nor = [],
        uv = [],
        lit = [],
        rand = [],
        tie = new Tied(live),
        idx = [];
      const inw = L.map((g, q) => {
        const h = ax === "j" ? G[from * z + q][at === 0 ? 1 : at * z - 1] : G[at === 0 ? 1 : at * z - 1][from * z + q];
        const d = [0, 1, 2].map((c) => g[c] - h[c]),
          l = Math.hypot(...d) || 1;
        return d.map((v) => v / l);
      });
      L.forEach((g, q) => {
        const l = Math.hypot(g[3], g[4], g[5]) || 1;
        for (let s = 0; s <= S; s++) {
          const t = (s / S) * Math.PI,
            c = Math.cos(t),
            e = Math.sin(t);
          for (let k = 0; k < 3; k++) {
            const n = (g[3 + k] / l) * c + inw[q][k] * e;
            nor.push(n);
            pos.push(g[k] + (n * thick) / 2);
          }
          uv.push(g[6], g[7]);
          lit.push(g[8] * (1 - 0.6 * (s / S)));
          rand.push(99, 0);
          if (live) tie.put(cage.of(P, ...C[q]));
        }
      });
      for (let q = 0; q < L.length - 1; q++) {
        if (gone && gone[P.ids[C[q][0]][C[q][1]]] && gone[P.ids[C[q + 1][0]][C[q + 1][1]]]) continue;
        for (let s = 0; s < S; s++) {
          const a = q * (S + 1) + s,
            b = a + S + 1;
          idx.push(a, b, b + 1, a, b + 1, a + 1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("ao", new THREE.Float32BufferAttribute(lit, 1));
      g.setAttribute("boord", new THREE.Float32BufferAttribute(rand, 2));
      g.setIndex(idx);
      out.rim.push([tie.on(g), photo ? 1 : -1]);
    }
  }
  return out;
}
/** Kraag: staat rond de hals omhoog en slaat naar buiten om. */
function collar(cloth, N, size, o, live, ao) {
  const { TF, TB, In, N: n, M } = cloth.neck,
    fine = cloth.coarse ? 2 : 1,
    e = (o.reach ?? 2) * fine,
    ids = [];
  for (let i = In + e; i > In; i--) ids.push(TF[i][M]);
  for (let i = In; i <= n - In; i++) ids.push(TB[i][M]);
  for (let i = n - In - 1; i >= n - In - e; i--) ids.push(TF[i][M]);
  const p = cloth.pos;
  let P = ids.map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]);
  for (let k = 0; k < 3 * fine * fine; k++)
    P = P.map((q, i) => (i && i < P.length - 1 ? q.map((v, c) => (P[i - 1][c] + 2 * v + P[i + 1][c]) / 4) : q));
  const c = P.reduce((s, q) => [s[0] + q[0] / P.length, 0, s[2] + q[2] / P.length], [0, 0, 0]),
    up = o.up ?? 3,
    down = o.down ?? 4.4,
    out = o.out ?? 1.5,
    prof = [
      [-0.25, -0.6],
      [-0.15, up * 0.5],
      [0, up * 0.92],
      [0.28, up * 1.05],
      [0.6, up * 0.98],
      [out * 0.75, up - down * 0.45],
      [out, up - down * 0.85],
      [out + 0.12, up - down],
      [out - 0.18, up - down + 0.05],
    ];
  const pos = [],
    uv = [],
    idx = [],
    S = prof.length;
  const G = up2(
    P.map((q, i) => {
      const t = (i / (P.length - 1)) * 2 - 1,
        w = Math.max(0.12, Math.min(1, (1 - Math.abs(t)) * (o.taper ?? 5) + 0.12)),
        r = [q[0] - c[0], q[2] - c[2]],
        l = Math.hypot(...r) || 1;
      return prof.map(([a, b]) => [
        q[0] + (r[0] / l) * a * (0.4 + 0.6 * w),
        q[1] + b * w,
        q[2] + (r[1] / l) * a * (0.4 + 0.6 * w),
        0.5 + t * 0.16,
        0.42 + b * 0.012 + a * 0.008,
      ]);
    }),
  );
  const nu = G.length,
    nv = G[0].length,
    cage = cages(cloth),
    tie = new Tied(live),
    lit = [];
  G.forEach((col, i) =>
    col.forEach((g, j) => {
      pos.push(g[0], g[1], g[2]);
      uv.push(g[3], g[4]);
      if (live) tie.put(cage.by.get(ids[Math.min(ids.length - 1, i >> 1)]));
      // de kraag staat: binnenin en onder de omslag is het donkerder
      const t = j / (nv - 1);
      lit.push(0.35 + 0.65 * Math.min(1, Math.abs(t - 0.02) * 2.4) * (t > 0.86 ? 0.8 : 1));
    }),
  );
  for (let i = 0; i < nu - 1; i++)
    for (let j = 0; j < nv - 1; j++) {
      const a = i * nv + j,
        b = a + nv;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("ao", new THREE.Float32BufferAttribute(lit, 1));
  g.setAttribute("boord", new THREE.Float32BufferAttribute(lit.map(() => [99, 0]).flat(), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return tie.on(g);
}
/** Naad: een smal donker spoor net boven de stof. */
function seam(cloth, N, ids, thick, wd, live, cage, gone) {
  const p = cloth.pos,
    line = ids.map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2], N[v * 3], N[v * 3 + 1], N[v * 3 + 2]]),
    L = cloth.coarse ? line : up2([line, line])[0],
    tie = new Tied(live),
    pos = [],
    nor = [],
    uv = [],
    idx = [];
  L.forEach((g, i) => {
    const a = L[Math.max(0, i - 1)],
      b = L[Math.min(L.length - 1, i + 1)],
      t = [0, 1, 2].map((k) => b[k] - a[k]),
      n = [g[3], g[4], g[5]],
      s = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]],
      l = Math.hypot(...s) || 1;
    for (const q of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        pos.push(g[k] + n[k] * (thick / 2 + 0.05) + (s[k] / l) * wd * q);
        nor.push(n[k]);
      }
      uv.push((q + 1) / 2, i / 2);
      if (live) tie.put(cage.by.get(ids[i]));
    }
  });
  for (let i = 0; i < L.length - 1; i++) {
    if (gone && gone[ids[i]] && gone[ids[i + 1]]) continue;
    const a = i * 2;
    idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return tie.on(g);
}
let seamTex;
const seamMap = () => {
  if (seamTex) return seamTex;
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 4;
  const x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 32, 0);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(0.42, "rgba(0,0,0,.18)");
  g.addColorStop(0.5, "rgba(0,0,0,.62)");
  g.addColorStop(0.58, "rgba(0,0,0,.18)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 4);
  return (seamTex = new THREE.CanvasTexture(c));
};
function tex(im, r) {
  const c = document.createElement("canvas");
  c.width = im.width;
  c.height = im.height;
  c.getContext("2d").putImageData(new ImageData(im.data, im.width, im.height), 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = r.capabilities.getMaxAnisotropy();
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
/** Voor- en achterkant delen hun rand niet: punten op dezelfde plek krijgen dezelfde richting, anders zie je daar een knik in het licht. */
function weld(g) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    M = new Map(),
    key = (i) => `${Math.round(p.getX(i) * 200)},${Math.round(p.getY(i) * 200)},${Math.round(p.getZ(i) * 200)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i),
      v = M.get(k) || [0, 0, 0];
    v[0] += n.getX(i);
    v[1] += n.getY(i);
    v[2] += n.getZ(i);
    M.set(k, v);
  }
  for (let i = 0; i < p.count; i++) {
    const v = M.get(key(i)),
      l = Math.hypot(...v) || 1;
    n.setXYZ(i, v[0] / l, v[1] / l, v[2] / l);
  }
}
/** Pluis: dezelfde vorm nog een paar keer, steeds iets verder naar buiten, met alleen de langste haartjes erop. */
export function hairs(geo, mat, live) {
  const q = new THREE.InstancedMesh(geo, mat, LAGEN),
    I = new THREE.Matrix4();
  for (let i = 0; i < LAGEN; i++) q.setMatrixAt(i, I);
  q.receiveShadow = true;
  q.frustumCulled = !live;
  q.raycast = () => {};
  return q;
}
/** Een eenvoudig materiaal (naden) met de stof mee laten bewegen. */
function sway(m, live, cm) {
  m.defines = { GOLF: "" };
  m.onBeforeCompile = (s) => {
    bend(s, { golf: { value: live.tex }, lift: { value: cm } });
    s.vertexShader = s.vertexShader
      .replace("void main() {", "uniform float lift;\nvoid main() {")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvec4 dichter = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + lift, 1.);\ngl_Position.z = dichter.z / dichter.w * gl_Position.w;",
      );
  };
  m.customProgramCacheKey = () => "naad";
}
export class Viewer {
  constructor(el, o = {}) {
    const r = (this.r = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: !!o.keep,
      powerPreference: "high-performance",
    }));
    r.setPixelRatio(Math.min(o.dpr ?? 2, globalThis.devicePixelRatio || 1));
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    el.appendChild(r.domElement);
    this.el = el;
    const s = (this.scene = new THREE.Scene()),
      pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    s.environmentIntensity = 0.45;
    // licht van opzij: dan gooit elke plooi en elke steek een eigen schaduwtje
    const key = new THREE.DirectionalLight(0xfff4e6, 2.45);
    key.position.set(-145, 218, 112);
    key.target.position.set(0, 105, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -75, right: 75, top: 90, bottom: -110, near: 40, far: 420 });
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.6;
    key.shadow.radius = 5;
    const lamp = (this.lamp = new THREE.Group());
    lamp.add(key, key.target);
    s.add(lamp);
    const rim = new THREE.DirectionalLight(0xdfe8ff, 1.5);
    rim.position.set(150, 155, -95);
    lamp.add(rim, rim.target);
    rim.target.position.set(0, 105, 0);
    this.cam = new THREE.PerspectiveCamera(24, 1, 10, 1200);
    this.root = new THREE.Group();
    s.add(this.root);
    this.yaw = 0;
    this.pitch = 0.04;
    this.dist = 260;
    this.mid = new THREE.Vector3(0, 115, 0);
    this.size();
  }
  /** Een stapje minder scherp. Geeft false als het niet minder kan. */
  softer() {
    const now = this.r.getPixelRatio();
    if (now <= 1) return false;
    this.r.setPixelRatio(Math.max(1, now - 0.4));
    this.size();
    return true;
  }
  size() {
    const w = this.el.clientWidth || 390,
      h = this.el.clientHeight || 520;
    this.r.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }
  /** o: { kind, thick, cm, lift, under, live, ao }. live: de bewegende kooi (live.js), ao: licht per stofpunt (shade). */
  add(cloth, im, o = {}) {
    const size = [im.front.width, im.front.height],
      live = o.live,
      kind = o.kind ?? "jersey",
      thick = o.thick ?? KIND[kind].thick ?? 0.35,
      grp = new THREE.Group();
    if (live) {
      live.tex = new THREE.DataTexture(live.data, 256, live.high, THREE.RGBAFormat, THREE.FloatType);
      live.tex.needsUpdate = true;
    }
    const g = geometry(cloth, size, thick, o),
      glow = tint(im.front).lerp(new THREE.Color(0.6, 0.6, 0.6), 0.35),
      base = { kind, cm: o.cm ?? [60, 60], live, lift: o.lift ?? 0, glow },
      maps = { front: tex(im.front, this.r), back: tex(im.back, this.r) },
      F = material({ ...base, map: maps.front }),
      K = material({ ...base, map: maps.back }),
      // de voering ligt een tikje dieper, anders flitst die langs scherpe plooien door de buitenkant heen
      I = material({ ...base, lift: base.lift - 1.2, map: tex(im.inside, this.r), back: true }),
      dark = live && shadow(live);
    const add = (geo, m, cast = true) => {
      const q = new THREE.Mesh(geo, m);
      q.castShadow = cast && !o.under;
      q.receiveShadow = true;
      if (live) {
        q.customDepthMaterial = dark;
        q.frustumCulled = false;
      }
      grp.add(q);
    };
    g.front.forEach((q) => add(q, F));
    g.back.forEach((q) => add(q, K));
    g.in.forEach((q) => add(q, I, false));
    const Fr = material({ ...base, map: maps.front, side: THREE.DoubleSide }),
      Kr = material({ ...base, map: maps.back, side: THREE.DoubleSide });
    g.rim.forEach(([q, f]) => add(q, f > 0 ? Fr : Kr, false));
    if (KIND[kind].pluis && !o.under)
      for (const [L, map] of [
        [g.front, maps.front],
        [g.back, maps.back],
      ])
        for (const q of L) grp.add(hairs(q, material({ ...base, map, pluis: true }), live));
    const N = normals(cloth),
      cage = cages(cloth),
      sm = new THREE.MeshBasicMaterial({
        map: seamMap(),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        opacity: o.seam ?? 0.6,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    if (live) sway(sm, live, base.lift);
    for (const q of cloth.seams || []) {
      const e = new THREE.Mesh(seam(cloth, N, q, thick, 0.4, live, cage, o.gone), sm);
      e.frustumCulled = !live;
      grp.add(e);
    }
    if (cloth.collar) add(collar(cloth, N, size, cloth.collar, live), Kr);
    grp.userData.live = live;
    this.root.add(grp);
    return grp;
  }
  /** Bol geblazen vorm: schoenen, mutsen, tassen. */
  addPuff(p, im, o = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p.pos, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(p.uv, 2));
    if (p.tint) g.setAttribute("color", new THREE.BufferAttribute(p.tint, 3));
    g.setIndex([...p.front, ...p.back]);
    g.computeVertexNormals();
    weld(g);
    g.addGroup(0, p.front.length, 0);
    g.addGroup(p.front.length, p.back.length, 1);
    const kind = o.kind ?? "leer",
      glow = tint(im.front).lerp(new THREE.Color(0.6, 0.6, 0.6), 0.35),
      mat = (t, k) => material({ map: t, kind, cm: p.size, glow, colors: !!p.tint, side: THREE.DoubleSide, plain: true, ...k }),
      maps = [tex(im.front, this.r), tex(im.back, this.r)],
      q = new THREE.Mesh(
        g,
        maps.map((t) => mat(t)),
      );
    q.castShadow = q.receiveShadow = true;
    const grp = new THREE.Group();
    grp.add(q);
    if (KIND[kind].pluis > 0.1)
      grp.add(
        hairs(
          g,
          maps.map((t) => mat(t, { pluis: true, side: THREE.FrontSide })),
        ),
      );
    this.root.add(grp);
    return grp;
  }
  /** Zet alles net passend in beeld. even: het midden van de wereld blijft het midden van het beeld, ook met een tas aan een kant. */
  frame(pad = 1.12, even = false) {
    const b = new THREE.Box3().setFromObject(this.root);
    if (even) b.max.x = -(b.min.x = -Math.max(-b.min.x, b.max.x));
    const c = b.getCenter(new THREE.Vector3()),
      s = b.getSize(new THREE.Vector3()),
      t = Math.tan((this.cam.fov * Math.PI) / 360);
    this.mid.copy(c);
    this.dist = Math.max(s.y / 2 / t, Math.hypot(s.x, s.z * 0.6) / 2 / t / this.cam.aspect) * pad + s.z / 2;
  }
  /** Hoeveel centimeter er in één beeldpunt past. */
  get fine() {
    return (2 * Math.tan((this.cam.fov * Math.PI) / 360) * this.dist) / this.r.domElement.height;
  }
  draw() {
    const c = Math.cos(this.pitch);
    this.lamp.rotation.y = this.yaw;
    this.scene.environmentRotation.y = this.yaw;
    this.cam.position.set(
      this.mid.x + Math.sin(this.yaw) * c * this.dist,
      this.mid.y + Math.sin(this.pitch) * this.dist,
      this.mid.z + Math.cos(this.yaw) * c * this.dist,
    );
    this.cam.lookAt(this.mid);
    this.r.render(this.scene, this.cam);
  }
}
