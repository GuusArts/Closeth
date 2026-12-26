// De hele weg van uitgeknipte foto naar 3D-stuk: punten zoeken, controleren, knippen en klaarleggen.
import { hood, hoodArea, without } from "./hood.js";
import { load, prepare, run } from "./net.js";
import { top, trousers, skirt, STOF, VALT } from "./pattern.js";
import { puff } from "./puff.js";
import { kindOf } from "./stof.js";
import { shoes } from "./shoe.js";
import { backside, bleed, calm, inside, unshade } from "./fabric.js";

let net = null;
export const useNet = (W) => {
  net = load(W);
};
const has = (m, r) => r.test(`${m.subcategory || ""} ${m.name || ""}`.toLowerCase()),
  made = (m, r) => r.test((m.materials || []).join(" ").toLowerCase());
/** Welk naaipatroon hoort bij dit stuk? null = bol blazen. */
function family(m) {
  if (m.category === "shoes" || m.category === "accessory") return null;
  if (m.category === "bottom") return has(m, /\brok|skirt/) ? "s" : "b";
  if (m.category === "dress" || m.category === "top" || m.category === "outerwear") return "t";
  return undefined;
}
/** Maten en stof, zoals een kleermaker die inschat. Breedtes plat gemeten, in cm. */
function recipe(m, f) {
  const o = { pattern: m.pattern || undefined, look: { kind: kindOf(m) } };
  const denim = has(m, /jeans|denim|spijker/) || made(m, /denim/),
    leather = made(m, /leer|leather|suède|suede/);
  if (f === "t") {
    if (has(m, /blazer|colbert/))
      (Object.assign(o, { chest: 51, collar: { reach: 3 }, vee: 0.95, stof: STOF.colbert, sleeve: 15 }), (o.look.thick = 0.55));
    else if (has(m, /winterjas|parka|donsjas|puffer/))
      (Object.assign(o, { chest: 58, stof: STOF.dik, sleeve: 17.5 }), (o.look.thick = 1.1));
    else if (m.category === "outerwear") (Object.assign(o, { chest: 55, stof: STOF.colbert, sleeve: 16 }), (o.look.thick = 0.7));
    else if (has(m, /overhemd|blouse|shirt met knoop/) || (has(m, /hemd/) && !has(m, /onderhemd/)))
      Object.assign(o, { chest: 53, collar: { reach: 2 }, vee: 0.7, stof: STOF.dun });
    else if (has(m, /polo/)) Object.assign(o, { chest: 51, collar: { reach: 2, up: 2.6, down: 3.8 }, vee: 0.7 });
    else if (has(m, /trui|vest|hoodie|sweater/)) (Object.assign(o, { chest: 53 }), (o.look.thick = 0.6));
    else if (m.category === "dress") Object.assign(o, { chest: 45, stof: STOF.dun });
    else if (has(m, /\btop\b/)) Object.assign(o, { chest: 45, stof: STOF.dun });
    else o.chest = 51;
  } else if (f === "b") {
    o.long = !has(m, /kort|short|bermuda|capri|driekwart|7\/8|cropped/);
    if (has(m, /legging|sport/)) Object.assign(o, { stof: STOF.tricot, waist: 38 });
    else o.stof = denim ? STOF.denim : STOF.stevig;
  } else if (f === "s") Object.assign(o, { waist: 38, stof: denim || leather ? STOF.stevig : STOF.dun });
  if (m.fabric && VALT[o.look.kind]) {
    // De app weet de stof. Die bepaalt hoe het valt; een blazer of jas houdt daarbij zijn voering en blijft dus nooit slapper dan een jas hoort.
    const { thick, ...valt } = VALT[o.look.kind],
      lined = has(m, /blazer|colbert/) || (m.category === "outerwear" && !/^(nylon|jersey|brei|satijn)$/.test(o.look.kind)),
      base = lined ? STOF.colbert : null;
    o.stof = base ? { ...valt, bend: Math.min(valt.bend, base.bend), shear: Math.min(valt.shear, base.shear), core: Math.min(valt.core ?? 1, base.core) } : valt;
    o.look.thick = Math.max(thick, m.category === "outerwear" ? 0.5 : 0);
  }
  return o;
}
const N = {
  t: "nL nR nB nF sL sR aL aR coL ciL coR ciR eoL eiL eoR eiR wL wR hL hC hR",
  b: "wL wR wF hipL hipR cr koL kiL kiR koR hoL hiL hiR hoR",
  s: "wL wR wF hL hC hR",
};
const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
  far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Zoekt de punten en zet ze recht waar ze elkaar tegenspreken. */
export function points(im, m = {}) {
  if (m.L) return { f: family(m), L: m.L, sure: {}, bare: !!m.bare, fine: true };
  let f = family(m);
  if (f === null || !net) return { f: null, L: null };
  const P = prepare(im),
    { pts, kind, shade } = run(net, P.x);
  if (f === undefined) f = "tbs"[[0, 1, 2].reduce((a, i) => (kind[i] > kind[a] ? i : a), 0)];
  const L = {},
    sure = {};
  for (const n of N[f].split(" ")) {
    L[n] = P.back(pts[`${f}.${n}`]);
    sure[n] = pts[`${f}.${n}`].p;
  }
  const bare = f === "t" && (kind[3] < 0 || has(m, /mouwloos|hemdje|tanktop|singlet|bodywarmer/));
  if (f === "t") {
    if (bare) for (const n of "coL ciL coR ciR eoL eiL eoR eiR".split(" ")) delete L[n];
    L.nB = [(L.nL[0] + L.nR[0]) / 2, Math.min(L.nB[1], (L.nL[1] + L.nR[1]) / 2 + far(L.nL, L.nR) * 0.12)];
    L.nF[1] = Math.max(L.nF[1], L.nB[1] + 2);
  }
  if (f === "b") L.wB = [L.wF[0], Math.min(L.wF[1], (L.wL[1] + L.wR[1]) / 2)];
  return { f, L, sure, bare, shade, box: P.box, fine: sane(f, L, bare) };
}
function sane(f, L, bare) {
  const asc = (...a) => a.every((v, i) => !i || v > a[i - 1]);
  if (f === "t")
    return (
      asc(L.sL[0], L.nL[0], L.nR[0], L.sR[0]) &&
      asc(L.nL[1], L.aL[1], L.hL[1]) &&
      asc(L.nR[1], L.aR[1], L.hR[1]) &&
      L.aL[0] < L.aR[0] &&
      L.hL[0] < L.hR[0] &&
      far(L.sL, L.aL) > 4 &&
      far(L.sR, L.aR) > 4 &&
      (bare || (far(L.coL, L.ciL) > 3 && far(L.coR, L.ciR) > 3))
    );
  if (f === "b")
    return (
      asc(L.wL[0], L.cr[0], L.wR[0]) &&
      L.cr[1] > L.wF[1] &&
      L.hoL[1] > L.wL[1] &&
      L.hoR[1] > L.wR[1] &&
      far(L.hoL, L.hiL) > 3 &&
      far(L.hoR, L.hiR) > 3
    );
  return L.wL[0] < L.wR[0] && L.hL[0] < L.hR[0] && L.hL[1] > L.wL[1] && L.hR[1] > L.wR[1];
}
/** Hoe goed dekken de patroondelen het kledingstuk op de foto? (overlap / samen) */
export function cover(c, im) {
  const s = 160 / Math.max(im.width, im.height),
    w = Math.ceil(im.width * s),
    h = Math.ceil(im.height * s),
    k = document.createElement("canvas");
  k.width = w;
  k.height = h;
  const g = k.getContext("2d", { willReadFrequently: true });
  for (const P of c.panels)
    if (P.face > 0) {
      const u = P.uv,
        a = u.length - 1,
        b = u[0].length - 1;
      g.beginPath();
      const go = (p) => g.lineTo(p[0] * s, p[1] * s);
      for (let i = 0; i <= a; i++) go(u[i][0]);
      for (let j = 0; j <= b; j++) go(u[a][j]);
      for (let i = a; i >= 0; i--) go(u[i][b]);
      for (let j = b; j >= 0; j--) go(u[0][j]);
      g.fill();
    }
  const d = g.getImageData(0, 0, w, h).data;
  let both = 0,
    any = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const A = d[(y * w + x) * 4 + 3] > 127,
        B =
          im.data[
            (Math.min(im.height - 1, Math.round((y + 0.5) / s)) * im.width + Math.min(im.width - 1, Math.round((x + 0.5) / s))) * 4 + 3
          ] > 127;
      if (A && B) both++;
      if (A || B) any++;
    }
  return both / Math.max(1, any);
}
/** Stof zonder randjes achtergrond en zonder meegefotografeerde schaduw. */
export const cloth = (im, q) => (q.shade ? unshade(bleed(im), q.shade, q.box) : bleed(im));
/** im: ImageData met doorzichtige achtergrond. m: wat de app van het stuk weet. over: maten opleggen, bv. ruimer over een trui heen. */
export function tailor(im, m = {}, over = {}, q = net || m.L ? points(im, m) : { f: null }, front = cloth(im, q)) {
  const ins = (x, y) => {
    x |= 0;
    y |= 0;
    return x >= 0 && y >= 0 && x < im.width && y < im.height && im.data[(y * im.width + x) * 4 + 3] > 128;
  };
  if (q.f && q.fine) {
    const r = recipe(m, q.f),
      o = {
        ...r,
        ...over,
        chest: Math.max(r.chest ?? 0, over.chest ?? 0) || undefined,
        sleeve: Math.max(r.sleeve ?? 0, over.sleeve ?? 0) || undefined,
      };
    if (q.bare) o.sleeveless = true;
    const c = { t: top, b: trousers, s: skirt }[q.f](q.L, ins, o),
      area = q.f === "t" ? hoodArea(im, q.L, has(m, /hoodie|capuchon|parka|anorak/)) : null,
      iou = cover(c, area ? without(im, area) : im);
    if (iou > 0.72) {
      let back = backside(front, c, o.pattern);
      if (back.type === "solid" && !front.calm) {
        // bij spijkerstof horen lichte dijen en knieën erbij
        calm(front, c.box, o.look.kind === "denim" ? 0.45 : 0.85);
        front.calm = true;
        back = backside(front, c, "solid");
      }
      const maps = { front, back, inside: inside(front) };
      return {
        cloth: c,
        chest: o.chest ?? 51,
        iou,
        points: q,
        front,
        f: q.f,
        look: { ...o.look, cm: [im.width * c.px, im.height * c.px] },
        maps,
        hood: area && hood(im, area, maps.back, c.px),
      };
    }
    q.iou = iou;
  }
  // laarzen en hakken staan rechtop op de foto; platte schoenen liggen er van boven op
  const tall = m.category === "shoes" && has(m, /laars|laarzen|hakken|pumps/),
    cm =
      m.category === "shoes"
        ? tall
          ? 38
          : 30
        : has(m, /pet|muts|hoed|cap/)
          ? 25
          : has(m, /tas/)
            ? 34
            : has(m, /zonnebril/)
              ? 14
              : has(m, /horloge/)
                ? 20
                : has(m, /riem|sjaal/)
                  ? 40
                  : m.category === "accessory"
                    ? 26
                    : 70,
    flat = m.category === "shoes" && !tall && im.width < im.height * 1.1; // een paar recht van boven is hoger dan breed
  // rond als een muts; een pet met klep houdt zijn eigen vorm
  const ratio = im.width / im.height,
    hat = has(m, /pet|muts|hoed|cap/) && (!has(m, /pet|cap/) || (ratio > 0.95 && ratio < 1.45)),
    p = (flat && shoes(im)) || puff(im, { cm, fat: m.category === "shoes" ? 0.95 : 0.8, round: hat ? 1.08 : 0 }),
    { width: w, height: h } = im;
  return {
    puff: p,
    points: q,
    front,
    f: null,
    look: { kind: hat && !has(m, /pet|cap/) ? "brei" : kindOf(m) },
    maps: {
      front,
      back: p.sides
        ? backside(
            front,
            {
              box: [w * 0.25, h * 0.35, w * 0.75, h * 0.9],
              soft: 0.2,
              // van onder naar boven, zoals bij de naden van een kledingstuk
              sides: p.sides.map((s) => [...s].sort((a, b) => b[1] - a[1])),
            },
            "solid",
          )
        : front,
    },
  };
}
