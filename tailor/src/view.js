import * as THREE from "three";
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
export function geometry(cloth, size, thick) {
  const N = normals(cloth),
    p = cloth.pos,
    out = { front: [], back: [], in: [], rim: [] };
  for (const P of cloth.panels) {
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
      ]),
    );
    G = up2(G);
    const nu = G.length,
      nv = G[0].length,
      make = (s) => {
        const pos = new Float32Array(nu * nv * 3),
          nor = new Float32Array(nu * nv * 3),
          uv = new Float32Array(nu * nv * 2),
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
            if (i < nu - 1 && j < nv - 1) {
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
        g.setIndex(idx);
        return g;
      };
    const photo = P.face > 0 || P.name.startsWith("mouw");
    out[photo ? "front" : "back"].push(make(1));
    out.in.push(make(-1));
    // omgeslagen rand bij hals, zoom, boord
    for (const [ax, at, from, to] of P.open || []) {
      const L = [];
      for (let q = from * 2; q <= to * 2; q++) L.push(ax === "j" ? G[q][at * 2] : G[at * 2][q]);
      const S = 5,
        pos = [],
        nor = [],
        uv = [],
        idx = [];
      const inw = L.map((g, q) => {
        const h = ax === "j" ? G[from * 2 + q][at === 0 ? 1 : at * 2 - 1] : G[at === 0 ? 1 : at * 2 - 1][from * 2 + q];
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
        }
      });
      for (let q = 0; q < L.length - 1; q++)
        for (let s = 0; s < S; s++) {
          const a = q * (S + 1) + s,
            b = a + S + 1;
          idx.push(a, b, b + 1, a, b + 1, a + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      out.rim.push([g, photo ? 1 : -1]);
    }
  }
  return out;
}
/** Kraag: staat rond de hals omhoog en slaat naar buiten om. */
function collar(cloth, N, size, o) {
  const { TF, TB, In, N: n, M } = cloth.neck,
    e = o.reach ?? 2,
    ids = [];
  for (let i = In + e; i > In; i--) ids.push(TF[i][M]);
  for (let i = In; i <= n - In; i++) ids.push(TB[i][M]);
  for (let i = n - In - 1; i >= n - In - e; i--) ids.push(TF[i][M]);
  const p = cloth.pos;
  let P = ids.map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]);
  for (let k = 0; k < 3; k++) P = P.map((q, i) => (i && i < P.length - 1 ? q.map((v, c) => (P[i - 1][c] + 2 * v + P[i + 1][c]) / 4) : q));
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
    nv = G[0].length;
  for (const col of G)
    for (const g of col) {
      pos.push(g[0], g[1], g[2]);
      uv.push(g[3], g[4]);
    }
  for (let i = 0; i < nu - 1; i++)
    for (let j = 0; j < nv - 1; j++) {
      const a = i * nv + j,
        b = a + nv;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Naad: een smal donker spoor net boven de stof. */
function seam(cloth, N, ids, thick, wd) {
  const p = cloth.pos,
    line = ids.map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2], N[v * 3], N[v * 3 + 1], N[v * 3 + 2]]),
    L = up2([line, line])[0],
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
    }
  });
  for (let i = 0; i < L.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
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
/** Fijn weefsel of breisel als reliëf. */
function weave(kind) {
  const n = 64,
    h = new Float32Array(n * n),
    at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x / n) * 8,
        v = (y / n) * 8;
      let q;
      if (kind === "keper") q = Math.sin((u + v) * Math.PI * 2) * 0.5;
      else if (kind === "brei") {
        const a = (u % 1) - 0.5;
        q = Math.cos((v + Math.abs(a) * 1.4) * Math.PI * 2) * 0.6 + Math.cos(a * Math.PI * 2) * 0.7;
      } else
        q = Math.max(
          Math.cos(u * Math.PI * 2) * Math.sign(Math.sin(v * Math.PI)),
          Math.cos(v * Math.PI * 2) * Math.sign(Math.sin(u * Math.PI)) * -1,
        );
      h[y * n + x] = q;
    }
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = at(x + 1, y) - at(x - 1, y),
        b = at(x, y + 1) - at(x, y - 1),
        l = Math.hypot(a, b, 2),
        i = (y * n + x) * 4;
      d[i] = 127 - (a / l) * 127;
      d[i + 1] = 127 - (b / l) * 127;
      d[i + 2] = 127 + (2 / l) * 127;
      d[i + 3] = 255;
    }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** Een laag eroverheen wint bij het tekenen een paar centimeter van wat eronder zit: een puntje shirt prikt dan nooit door de jas. */
function lift(grp, cm) {
  const seen = new Set();
  grp.traverse((q) => {
    if (!q.material || seen.has(q.material)) return;
    seen.add(q.material);
    q.material.onBeforeCompile = (s) => {
      s.uniforms.lift = { value: cm };
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float lift;")
        .replace(
          "#include <project_vertex>",
          "#include <project_vertex>\nvec4 dichter = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + lift, 1.);\ngl_Position.z = dichter.z / dichter.w * gl_Position.w;",
        );
    };
    q.material.customProgramCacheKey = () => "lift";
  });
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
    s.environmentIntensity = 0.55;
    const key = new THREE.DirectionalLight(0xfff4e6, 1.75);
    key.position.set(-95, 225, 140);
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
    const rim = new THREE.DirectionalLight(0xdfe8ff, 1.1);
    rim.position.set(130, 170, -120);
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
  size() {
    const w = this.el.clientWidth || 390,
      h = this.el.clientHeight || 520;
    this.r.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }
  add(cloth, im, o = {}) {
    const g = geometry(cloth, [im.front.width, im.front.height], o.thick ?? 0.35),
      grp = new THREE.Group(),
      wv = weave(o.weave || "tricot"),
      rep = o.cm ? [o.cm[0] / (o.wcm ?? 1.1), o.cm[1] / (o.wcm ?? 1.1)] : [40, 40];
    wv.repeat.set(...rep);
    const mat = (t, k = {}) =>
      new THREE.MeshPhysicalMaterial({
        map: t,
        roughness: o.rough ?? 0.86,
        metalness: 0,
        sheen: o.sheen ?? 0.35,
        sheenRoughness: 0.55,
        sheenColor: new THREE.Color(o.sheenColor ?? 0xffffff).multiplyScalar(0.35),
        normalMap: wv,
        normalScale: new THREE.Vector2(o.relief ?? 0.35, o.relief ?? 0.35),
        ...k,
      });
    const F = mat(tex(im.front, this.r)),
      K = mat(tex(im.back, this.r)),
      I = mat(tex(im.inside, this.r), { roughness: 0.95, sheen: 0 });
    const add = (geo, m) => {
      const q = new THREE.Mesh(geo, m);
      q.castShadow = q.receiveShadow = true;
      grp.add(q);
    };
    g.front.forEach((q) => add(q, F));
    g.back.forEach((q) => add(q, K));
    g.in.forEach((q) => add(q, I));
    const Fr = F.clone(),
      Kr = K.clone();
    Fr.side = Kr.side = THREE.DoubleSide;
    g.rim.forEach(([q, f]) => add(q, f > 0 ? Fr : Kr));
    const N = normals(cloth),
      sm = new THREE.MeshBasicMaterial({
        map: seamMap(),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        opacity: o.seam ?? 0.75,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    for (const q of cloth.seams || []) grp.add(new THREE.Mesh(seam(cloth, N, q, o.thick ?? 0.35, 0.45), sm));
    if (cloth.collar) {
      const m = K.clone();
      m.side = THREE.DoubleSide;
      add(collar(cloth, N, [im.front.width, im.front.height], cloth.collar), m);
    }
    if (o.lift) lift(grp, o.lift);
    if (o.under) grp.traverse((q) => (q.castShadow = false));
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
    const wv = weave(o.weave || "tricot");
    wv.repeat.set(p.size[0] / 0.9, p.size[1] / 0.9);
    const mat = (t) =>
      new THREE.MeshPhysicalMaterial({
        map: tex(t, this.r),
        vertexColors: !!p.tint,
        roughness: o.rough ?? 0.7,
        metalness: 0,
        sheen: o.sheen ?? 0.2,
        sheenRoughness: 0.6,
        normalMap: wv,
        normalScale: new THREE.Vector2(o.relief ?? 0.15, o.relief ?? 0.15),
        side: THREE.DoubleSide,
      });
    const q = new THREE.Mesh(g, [mat(im.front), mat(im.back)]);
    q.castShadow = q.receiveShadow = true;
    const grp = new THREE.Group();
    grp.add(q);
    this.root.add(grp);
    return grp;
  }
  frame(pad = 1.12) {
    const b = new THREE.Box3().setFromObject(this.root),
      c = b.getCenter(new THREE.Vector3()),
      s = b.getSize(new THREE.Vector3()),
      t = Math.tan((this.cam.fov * Math.PI) / 360);
    this.mid.copy(c);
    this.dist = Math.max(s.y / 2 / t, Math.hypot(s.x, s.z * 0.6) / 2 / t / this.cam.aspect) * pad + s.z / 2;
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
