// Hoe een stof eruitziet van dichtbij: draden, steken, pluis, zomen en schaduw tussen de lagen.
// De foto geeft de kleur en het patroon; een foto van een heel kledingstuk is te grof voor draden, dus die weven we zelf.
import * as THREE from "three";
import { STITCH } from "./knit.js";

const T = 256;
let seed = 5;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  mod = (a, n) => ((a % n) + n) % n;
/** Ruis die naadloos herhaalt, n vakjes breed. */
function noise(n, m = n) {
  const G = Float32Array.from({ length: n * m }, rnd);
  return (u, v) => {
    const x = mod(u, 1) * n,
      y = mod(v, 1) * m,
      i = x | 0,
      j = y | 0,
      f = x - i,
      g = y - j,
      a = f * f * (3 - 2 * f),
      b = g * g * (3 - 2 * g),
      q = (p, r) => G[(r % m) * n + (p % n)];
    return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
  };
}
/** Geweven: over(i, j) zegt of de lengtedraad (true) of de dwarsdraad boven ligt. Geeft [hoogte, licht, dwarsdraad]. */
function woven(n, over, { round = 1, slub = 0.12, hair = 0.12, light = 0 } = {}) {
  const a = Array.from({ length: n }, () => 1 + (rnd() - 0.5) * 2 * slub),
    b = Array.from({ length: n }, () => 1 + (rnd() - 0.5) * 2 * slub),
    fine = noise(64),
    long = noise(n * 2, 12),
    wide = noise(12, n * 2);
  return (u, v) => {
    const x = u * n,
      y = v * n,
      i = mod(Math.floor(x), n),
      j = mod(Math.floor(y), n),
      up = over(i, j),
      fx = x - Math.floor(x) - 0.5,
      fy = y - Math.floor(y) - 0.5,
      // hoe ver loopt deze draad nog bovenlangs? Aan de uiteinden duikt hij weg
      dive = up
        ? over(i, mod(j + Math.sign(fy), n))
          ? 1
          : Math.cos(fy * Math.PI)
        : over(mod(i + Math.sign(fx), n), j)
          ? Math.cos(fx * Math.PI)
          : 1,
      side = Math.sqrt(Math.max(0, 1 - (2 * (up ? fx : fy)) ** 2 * 0.96)),
      twist = 0.5 + 0.5 * Math.sin((up ? fy * 2.4 + fx * 1.2 : fx * 2.4 + fy * 1.2) * Math.PI * 2 + i + j),
      h = (0.25 + 0.75 * side) * (0.35 + 0.65 * dive) * round + twist * 0.08 + (fine(u, v) - 0.5) * hair,
      lit = (up ? a[i] : b[j]) * (0.72 + 0.34 * h) + ((up ? long(u, v) : wide(u, v)) - 0.5) * hair + (up ? 0 : light);
    return [h, lit, up ? 0 : 1];
  };
}
/** Gebreid: de hoogtekaart van een echte steek, n steken breed. */
function knitted(kind, n, m, hair) {
  const raw = atob(STITCH[kind]),
    H = (x, y) => raw.charCodeAt((mod(y, 72) | 0) * 96 + (mod(x, 96) | 0)) / 255,
    soft = (x, y) => {
      const i = Math.floor(x),
        j = Math.floor(y),
        f = x - i,
        g = y - j;
      return (H(i, j) * (1 - f) + H(i + 1, j) * f) * (1 - g) + (H(i, j + 1) * (1 - f) + H(i + 1, j + 1) * f) * g;
    },
    tone = Array.from({ length: n * m }, () => 1 + (rnd() - 0.5) * 0.12),
    wx = noise(n, m),
    wy = noise(n, m),
    fine = noise(96),
    ply = noise(48);
  return (u, v) => {
    const x = (u + (wx(u, v) - 0.5) * 0.02) * n,
      y = (v + (wy(u, v) - 0.5) * 0.02) * m,
      h = soft(x * 96, y * 72) + (fine(u, v) - 0.5) * hair + (ply(u, v) - 0.5) * hair * 0.7;
    // de draad bestaat uit twee gedraaide strengen: fijne schuine streepjes over elke lus
    const s = Math.sin((x * 9 + (mod(x, 1) < 0.5 ? 1 : -1) * y * 7) * Math.PI * 2) * 0.5 + 0.5;
    return [
      h + s * 0.05,
      tone[mod(Math.floor(y), m) * n + mod(Math.floor(x), n)] * (0.66 + 0.4 * Math.max(0, h) ** 0.7 + (s - 0.5) * 0.09),
      0,
    ];
  };
}
/** Dik breigaren van het maatje zelf: per lus zie je de vezels in de lengte van de draad lopen. v loopt omhoog. */
function yarn(n, m) {
  const f = knitted("plain", n, m, 0.03),
    long = noise(n * 30, m * 5),
    fine = noise(n * 60, m * 14),
    blot = noise(n * 2, m * 2);
  return (u, q) => {
    const v = 1 - q,
      [h, l] = f(u, v),
      x = u * n,
      y = v * m,
      s = mod(x, 1) < 0.5 ? 1 : -1,
      a = (x - (s * y) / 3) / n,
      k = long(a, v) - 0.5,
      e = fine(a, v) - 0.5;
    return [h + k * 0.09 + e * 0.05, l * (1 + k * 0.22 + e * 0.16 + (blot(u, v) - 0.5) * 0.1), 0];
  };
}
/** Leer: kleine blaasjes met groeven ertussen. */
function grain(n, k = 1) {
  const P = Array.from({ length: n * n }, () => [rnd(), rnd()]),
    big = noise(5);
  return (u, v) => {
    const x = u * n,
      y = v * n;
    let a = 9,
      b = 9;
    for (let q = -1; q < 2; q++)
      for (let r = -1; r < 2; r++) {
        const i = Math.floor(x) + q,
          j = Math.floor(y) + r,
          p = P[mod(j, n) * n + mod(i, n)],
          d = Math.hypot(i + p[0] - x, j + p[1] - y);
        if (d < a) [a, b] = [d, a];
        else if (d < b) b = d;
      }
    const h = clamp((b - a) * 2.6, 0, 1) ** 0.6 * k;
    return [h, 0.9 + 0.1 * h + (big(u, v) - 0.5) * 0.14, 0];
  };
}
function felt() {
  const a = noise(90),
    b = noise(40, 90),
    c = noise(10);
  return (u, v) => {
    const h = a(u, v) * 0.6 + b(u + v * 0.3, v) * 0.5;
    return [h, 0.82 + 0.3 * h + (c(u, v) - 0.5) * 0.1, 0];
  };
}
const TILES = {
  wol: () => yarn(4, 6),
  denim: () => woven(12, (i, j) => mod(i + j, 4) !== 0, { slub: 0.16, hair: 0.2, light: 0.1 }),
  keper: () => woven(16, (i, j) => mod(i + j, 3) !== 0, { slub: 0.06, hair: 0.1 }),
  tweed: () => woven(12, (i, j) => mod(i + j, 4) < 2, { slub: 0.22, hair: 0.42 }),
  katoen: () => woven(16, (i, j) => mod(i + j, 2) === 0, { slub: 0.07, hair: 0.08 }),
  linnen: () => woven(12, (i, j) => mod(i + j, 2) === 0, { slub: 0.26, hair: 0.2 }),
  satijn: () => woven(16, (i, j) => mod(i * 3 + j, 8) !== 0, { slub: 0.03, hair: 0.03, round: 0.6 }),
  jersey: () => knitted("plain", 6, 8, 0.12),
  brei: () => knitted("plain", 4, 6, 0.24),
  leer: () => grain(18),
  suede: () => felt(),
  corduroy: () => {
    const f = felt();
    return (u, v) => {
      const r = Math.abs(Math.sin(u * Math.PI * 6)) ** 0.55,
        [h, l] = f(u, v);
      return [r * 1.4 + h * 0.18, l * (0.55 + 0.5 * r), 0];
    };
  },
};
const made = {};
/** Tegel: rood en groen = richting, blauw = licht (128 is gewoon), alfa = pluis of dwarsdraad. */
export function tile(name, T = 256) {
  if (made[name]) return made[name];
  seed = 5 + name.length * 977;
  const f = TILES[name](),
    H = new Float32Array(T * T),
    L = new Float32Array(T * T),
    W = new Float32Array(T * T);
  let mean = 0;
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const [h, l, w] = f((x + 0.5) / T, (y + 0.5) / T),
        i = y * T + x;
      H[i] = h;
      L[i] = l;
      W[i] = w;
      mean += l / (T * T);
    }
  const d = new Uint8Array(T * T * 4),
    at = (x, y) => H[mod(y, T) * T + mod(x, T)];
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const i = y * T + x,
        a = (at(x + 1, y) - at(x - 1, y)) * 4.5,
        b = (at(x, y + 1) - at(x, y - 1)) * 4.5,
        l = Math.hypot(a, b, 1);
      d[i * 4] = 127.5 - (a / l) * 127;
      d[i * 4 + 1] = 127.5 - (b / l) * 127;
      d[i * 4 + 2] = clamp((L[i] / mean) * 128, 0, 255);
      d[i * 4 + 3] = W[i] * 255;
    }
  return (made[name] = texture(d, T));
}
function texture(d, n, m = n) {
  const t = new THREE.DataTexture(d, n, m);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
/** Haartjes: hoe lang is het pluis op elke plek? En een traag vlekje om alles net niet gelijk te maken. */
export function fibres() {
  if (made.pluis) return made.pluis;
  seed = 77;
  const n = 256,
    a = noise(128),
    b = noise(24),
    c = noise(5),
    d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n,
        v = y / n,
        i = (y * n + x) * 4;
      d[i] = clamp((a(u, v) * 0.9 + rnd() * 0.35 - 0.12) * 255, 0, 255);
      d[i + 1] = b(u, v) * 255;
      d[i + 2] = c(u, v) * 255;
      d[i + 3] = 255;
    }
  return (made.pluis = texture(d, n));
}
/**
 * cm: breedte van een tegel. relief: hoe diep. draad: hoe sterk de draden in kleur te zien zijn. wit: hoeveel de dwarsdraad oplicht.
 * pluis: haarlengte in cm. zoom: breedte van de zoom, stik: hoe zichtbaar het stiksel is.
 */
export const KIND = {
  denim: { tile: "denim", cm: 1.15, relief: 0.6, draad: 0.8, wit: 0.16, rough: 0.94, sheen: 0.16, zoom: 1.7, stik: 1, thick: 0.3 },
  keper: { tile: "keper", cm: 1.3, relief: 0.4, draad: 0.55, rough: 0.92, sheen: 0.16, zoom: 2.4, stik: 0.35 },
  tweed: { tile: "tweed", cm: 1.7, relief: 0.75, draad: 0.8, rough: 1, sheen: 0.4, pluis: 0.16, zoom: 2.6, stik: 0 },
  katoen: { tile: "katoen", cm: 1.2, relief: 0.3, draad: 0.4, rough: 0.9, sheen: 0.12, zoom: 0.9, stik: 0.45 },
  linnen: { tile: "linnen", cm: 1.7, relief: 0.5, draad: 0.45, rough: 0.94, sheen: 0.1, zoom: 1.8, stik: 0.35 },
  jersey: { tile: "jersey", cm: 1.25, relief: 0.4, draad: 0.45, rough: 0.95, sheen: 0.22, pluis: 0.05, zoom: 2, stik: 0.4 },
  brei: { tile: "brei", cm: 2.3, relief: 1.25, draad: 0.85, rough: 1, sheen: 0.45, pluis: 0.2, zoom: 0, stik: 0 },
  satijn: { tile: "satijn", cm: 1, relief: 0.12, draad: 0.2, rough: 0.42, sheen: 0.3, zoom: 0.7, stik: 0.2, streep: 0.5 },
  leer: { tile: "leer", cm: 2.6, relief: 0.3, draad: 0.6, rough: 0.5, sheen: 0, zoom: 1.2, stik: 0.7, lak: 0.25 },
  suede: { tile: "suede", cm: 1.6, relief: 0.3, draad: 0.7, rough: 1, sheen: 0.4, pluis: 0.06, zoom: 1.2, stik: 0.5 },
  corduroy: { tile: "corduroy", cm: 1.6, relief: 0.8, draad: 0.9, rough: 1, sheen: 0.45, pluis: 0.05, zoom: 2, stik: 0.3 },
  nylon: { tile: "katoen", cm: 0.7, relief: 0.12, draad: 0.15, rough: 0.55, sheen: 0.15, zoom: 1, stik: 0.4 },
  dons: { tile: "katoen", cm: 0.7, relief: 0.14, draad: 0.15, rough: 0.5, sheen: 0.2, zoom: 1.4, stik: 0.6 },
};
/** De stof uit de app (mobile/src/lib/fabric.ts) in de namen van hier. */
const NAMES = { tricot: "jersey", wol: "tweed" };
/** Welke stof is dit? Eerst wat de app weet, anders wat voor zo'n stuk gewoon is. */
export function kindOf(m) {
  const known = NAMES[m.fabric] ?? m.fabric;
  if (known && KIND[known]) return known;
  const s = `${m.subcategory || ""} ${m.name || ""}`.toLowerCase(),
    q = (m.materials || []).join(" ").toLowerCase(),
    all = `${s} ${q}`,
    is = (r) => r.test(all);
  if (is(/jeans|denim|spijker/)) return "denim";
  if (is(/corduroy|ribfluweel|\bribbroek/)) return "corduroy";
  if (is(/suède|suede|nubuck/)) return "suede";
  if (is(/\bleer|leather|leren/)) return "leer";
  if (is(/zijde|silk|satijn|satin/)) return "satijn";
  if (is(/linnen|linen/)) return "linnen";
  if (/donsjas|puffer|regenjas|windjack|bodywarmer/.test(s) || /nylon|polyamide/.test(q)) return "nylon";
  if (/trui|vest\b|cardigan|coltrui|muts|sjaal/.test(s)) return "brei";
  if (/hoodie|sweat|t-shirt|\btop\b|polo|legging|jogging|sport|longsleeve|hemdje/.test(s)) return "jersey";
  if (/overhemd|blouse|hemd/.test(s)) return "katoen";
  if (/wol|wool|tweed|kasjmier|cashmere/.test(q)) return "tweed";
  if (/blazer|colbert/.test(s)) return /check|ruit/.test(m.pattern || "") ? "tweed" : "keper";
  if (/mantel|winterjas|lange jas|peacoat/.test(s)) return "tweed";
  if (m.category === "shoes") return "leer";
  return m.category === "top" ? "jersey" : m.category === "dress" ? "katoen" : "keper";
}

const KOP = `
#ifdef GOLF
attribute vec4 kooi; attribute vec2 deel; attribute vec3 basis; attribute vec3 basisN;
uniform highp sampler2D golf;
vec3 haal(float q, int k) { int i = int(q + .5) * 2 + k; return texelFetch(golf, ivec2(i & 255, i >> 8), 0).xyz; }
void golven(inout vec3 p, inout vec3 n) {
  vec4 w = vec4((1. - deel.x) * (1. - deel.y), deel.x * (1. - deel.y), (1. - deel.x) * deel.y, deel.x * deel.y);
  vec3 P = haal(kooi.x, 0) * w.x + haal(kooi.y, 0) * w.y + haal(kooi.z, 0) * w.z + haal(kooi.w, 0) * w.w;
  vec3 N = normalize(haal(kooi.x, 1) * w.x + haal(kooi.y, 1) * w.y + haal(kooi.z, 1) * w.z + haal(kooi.w, 1) * w.w);
  vec3 M = normalize(basisN), v = cross(M, N), a = p - basis;
  float c = 1. / (1. + max(dot(M, N), -.9));
  p = P + a + cross(v, a) + cross(v, cross(v, a)) * c;
  n = n + cross(v, n) + cross(v, cross(v, n)) * c;
}
#else
void golven(inout vec3 p, inout vec3 n) {}
#endif
`;
/** Het deel dat ook de schaduw nodig heeft: de stof buigen. */
export function bend(s, u) {
  Object.assign(s.uniforms, u);
  s.vertexShader = s.vertexShader
    .replace("#include <common>", `#include <common>${KOP}`)
    .replace("#include <begin_vertex>", "vec3 gn = normal;\nvec3 transformed = vec3(position);\ngolven(transformed, gn);");
}
export function shadow(live) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.defines = { GOLF: "" };
  m.onBeforeCompile = (s) => bend(s, { golf: { value: live.tex } });
  m.customProgramCacheKey = () => "golfschaduw";
  return m;
}
export const LAGEN = 6;
/**
 * Materiaal voor een stuk stof.
 * o: { map, kind, cm: [breedte, hoogte van de foto], live, lift, glow (kleur van de glans), back, pluis (laag haartjes) }
 */
export function material(o) {
  const K = KIND[o.kind] ?? KIND.jersey,
    fluff = o.pluis ? (o.lengte ?? K.pluis) : 0,
    m = new THREE.MeshPhysicalMaterial({
      map: o.map,
      roughness: K.rough,
      metalness: 0,
      sheen: o.back ? 0.02 : K.sheen,
      sheenRoughness: 0.6,
      sheenColor: o.glow ?? new THREE.Color(0.5, 0.5, 0.5),
      clearcoat: K.lak ?? 0,
      clearcoatRoughness: 0.45,
      vertexColors: !!o.colors,
      side: o.side ?? THREE.FrontSide,
    }),
    u = {
      draden: { value: tile(K.tile) },
      haren: { value: fibres() },
      maat: { value: new THREE.Vector2(o.cm[0] / K.cm, o.cm[1] / K.cm) },
      foto: { value: new THREE.Vector2(o.cm[0], o.cm[1]) },
      aard: { value: new THREE.Vector4(K.relief, K.draad, K.wit ?? 0, K.streep ?? 0) },
      zoom: { value: new THREE.Vector3(K.zoom, K.stik, o.dark ? 1 : 0) },
      lift: { value: o.lift ?? 0 },
      vacht: { value: fluff },
    };
  if (o.live) u.golf = { value: o.live.tex };
  m.defines = { ...m.defines, ...(o.live ? { GOLF: "" } : {}), ...(fluff ? { PLUIS: "" } : {}), ...(o.plain ? { KAAL: "" } : {}) };
  if (fluff) Object.assign(m, { transparent: true, depthWrite: false });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    // op een vlakje dat je bijna van opzij ziet ligt het midden van een beeldpunt er vaak net naast: lees dan binnen het vlakje
    for (const [k, c] of [
      ["vertexShader", "uv_pars_vertex"],
      ["fragmentShader", "uv_pars_fragment"],
    ])
      s[k] = s[k].replace(`#include <${c}>`, THREE.ShaderChunk[c].replace(/\bvarying\b/g, "centroid varying"));
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>${KOP}
uniform float lift, vacht;
varying float vHaar;
#ifndef KAAL
attribute float ao; attribute vec2 boord;
#endif
centroid varying float vAo; centroid varying vec2 vRand;`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        "vec3 objectNormal = vec3(normal);\nvec3 plek = vec3(position);\ngolven(plek, objectNormal);",
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = plek;
vHaar = 0.;
#ifdef PLUIS
vHaar = (float(gl_InstanceID) + 1.) / ${LAGEN.toFixed(1)};
transformed += objectNormal * vacht * vHaar + vec3(0., -.25, 0.) * vacht * vHaar * vHaar;
#endif
#ifndef KAAL
vAo = ao; vRand = boord;
#else
vAo = 1.; vRand = vec2(99., 0.);
#endif`,
      )
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvec4 dichter = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + lift, 1.);\ngl_Position.z = dichter.z / dichter.w * gl_Position.w;",
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D draden, haren; uniform vec2 maat, foto; uniform vec4 aard; uniform vec3 zoom;
varying float vHaar; centroid varying float vAo; centroid varying vec2 vRand;
vec4 draad;
/** Zoom: de stof ligt daar dubbel, met een rij steken erlangs. */
float zoomhoogte(vec2 r) {
  if (zoom.x <= 0. || r.x > 6.) return 0.;
  float w = zoom.x, d = r.x - w, steek = abs(fract(r.y / .42) - .5);
  float gat = exp(-pow((d + .14) / .075, 2.)) * smoothstep(.12, .3, steek);
  return .05 * (1. - smoothstep(-.06, .06, d)) - .03 * exp(-pow((d + .14) / .11, 2.)) + .055 * gat * zoom.y;
}
mat3 vlakje(vec3 p, vec3 n, vec2 uv) {
  vec3 q0 = dFdx(p), q1 = dFdy(p), a = cross(q1, n), b = cross(n, q0);
  vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 t = a * s0.x + b * s1.x, c = a * s0.y + b * s1.y;
  float d = max(dot(t, t), dot(c, c));
  return mat3(t * (d == 0. ? 0. : inversesqrt(d)), c * (d == 0. ? 0. : inversesqrt(d)), n);
}
vec3 bult(vec3 p, vec3 n, float h) {
  vec3 a = dFdx(p), b = dFdy(p), r1 = cross(b, n), r2 = cross(n, a);
  float det = dot(a, r1) * (gl_FrontFacing ? 1. : -1.);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
draad = texture2D(draden, vMapUv * maat);
#ifdef PLUIS
{
  // van ver zijn haartjes niet los te zien, dan wordt het een zachte rand
  vec4 h1 = texture2D(haren, vMapUv * foto / 3.1);
  vec2 stap = fwidth(vMapUv * foto);
  float ver = smoothstep(.015, .11, max(stap.x, stap.y)),
    lang = h1.r * (.55 + .7 * h1.g);
  diffuseColor.a = mix(smoothstep(vHaar - .03, vHaar + .2, lang), .55 * (1. - vHaar), ver);
  if (diffuseColor.a < .02) discard;
  diffuseColor.rgb = diffuseColor.rgb * (.9 + .25 * vHaar);
}
#endif
{
  vec4 vlek = texture2D(haren, vMapUv * foto / 31.);
  diffuseColor.rgb *= mix(1., draad.b * 2., aard.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .55 + vec3(.42, .45, .5) * .5, draad.a * aard.z);
  diffuseColor.rgb *= .95 + .1 * vlek.b;
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `{
  mat3 vlak = vlakje(-vViewPosition, normal, vMapUv * foto);
  vec2 d = (draad.rg * 2. - 1.) * aard.x;
  vec3 glad = normal;
  normal = normalize(vlak * vec3(d, 1.));
  float hoog = zoomhoogte(vRand);
  if (zoom.x > 0. && vRand.x < 6.) normal = bult(-vViewPosition, normal, hoog);
  // op een scherp randje valt er soms niets te rekenen: dan gewoon de gladde stof
  if (!(dot(normal, normal) > .5)) normal = glad;
}`,
      )
      .replace(
        "#include <aomap_fragment>",
        `{
  // schaduw in plooien en onder lagen; in gekleurde stof kaatst het licht nog een keer, dus wordt het donker warmer in plaats van zwart
  vec3 a = pow(vec3(clamp(vAo, .02, 1.)), 1. - .45 * diffuseColor.rgb);
  reflectedLight.indirectDiffuse *= a;
  reflectedLight.directDiffuse *= mix(vec3(1.), a, .55);
  reflectedLight.indirectSpecular *= a;
  #ifdef USE_SHEEN
  sheenSpecularIndirect *= a; sheenSpecularDirect *= mix(vec3(1.), a, .7);
  #endif
}`,
      );
  };
  m.customProgramCacheKey = () => `stof${o.live ? 1 : 0}${fluff ? 1 : 0}${o.plain ? 1 : 0}`;
  return m;
}
/** Gemiddelde kleur van een foto, voor de glans. */
export function tint(im) {
  const d = im.data;
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (let i = 0; i < d.length; i += 4 * 97)
    if (d[i + 3] > 200) {
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
      n++;
    }
  const c = new THREE.Color().setRGB(r / (n || 1) / 255, g / (n || 1) / 255, b / (n || 1) / 255, THREE.SRGBColorSpace);
  return c;
}
