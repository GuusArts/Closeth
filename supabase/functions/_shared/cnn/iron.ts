// Strijkt een uitgeknipt kledingstuk: haalt kreukels en schaduwen eruit.
//
// Een kreukel maakt stof geleidelijk lichter of donkerder, maar verandert de kleur niet. Een
// opdruk, streep of naad is een harde stap, of een andere kleur. We verzamelen dus alleen de
// zachte helderheidsverschillen, maken daar een schaduwkaart van en delen die eruit.
// Ribstof en breisels wisselen ook zacht, maar regelmatig; die structuur blijft staan.
// De gewone foto blijft altijd bewaard.

import { type Care, care } from "../fabric.ts";

const N = 256, SIZE = N * N;
const STEP = 0.13;    // grotere helderheidsstap tussen twee punten: opdruk of naad
const TINT = 0.022;   // groter kleurverschil: een andere kleur stof
const REST = 0.1;     // een tiende van de vorm blijft, anders lijkt het van karton
const THIN = 0.05, THIN_OFF = 0.55; // haardunne vouwresten: hoe zwak, en hoeveel ervan weg
const LIMIT = 0.8;
const SAME = 0.1;     // zo ver mag de kleur door gekleurd licht verschuiven en toch dezelfde stof zijn

export interface Press extends Care {
  /** Zit er een opdruk of patroon op? Dan zijn we voorzichtig: een opdruk in bijna dezelfde kleur lijkt op een vouw. */
  print?: boolean;
  /** 0-1: hoe zeker is dit stuk wit? Wit wordt op een foto snel grijs of blauw. */
  white?: number;
}

/** Een kant op uitsmeren. Links en rechts tellen even zwaar, dus die gaan samen; buiten het raster is alles nul. */
function smear(a: Float32Array, k: Float32Array, down: boolean): Float32Array {
  const out = new Float32Array(SIZE), r = k.length - 1;
  if (down) {
    for (let y = 0; y < N; y++) {
      const o = y * N;
      for (let x = 0; x < N; x++) out[o + x] = a[o + x] * k[0];
      for (let d = 1; d <= r; d++) {
        const c = k[d], u = o - d * N, l = o + d * N;
        if (u >= 0) for (let x = 0; x < N; x++) out[o + x] += a[u + x] * c;
        if (l < SIZE) for (let x = 0; x < N; x++) out[o + x] += a[l + x] * c;
      }
    }
    return out;
  }
  const row = new Float32Array(N + 2 * r);
  for (let o = 0; o < SIZE; o += N) {
    for (let x = 0; x < N; x++) row[x + r] = a[o + x];
    for (let x = 0; x < N; x++) {
      const at = x + r;
      let s = row[at] * k[0];
      for (let d = 1; d <= r; d++) s += (row[at - d] + row[at + d]) * k[d];
      out[o + x] = s;
    }
  }
  return out;
}

/** Vaag met gewicht, zodat de lege achtergrond niet meetelt. Het gewicht is voor alle lagen gelijk, dus dat rekenen we een keer uit. */
function blurs(v: Float32Array[], m: Float32Array, sigma: number): Float32Array[] {
  const k = Float32Array.from({ length: Math.ceil(sigma * 2.5) + 1 }, (_, i) => Math.exp(-(i ** 2) / (2 * sigma * sigma)));
  const w = smear(smear(m, k, false), k, true);
  return v.map((layer) => {
    const a = new Float32Array(SIZE);
    for (let i = 0; i < SIZE; i++) a[i] = layer[i] * m[i];
    const out = smear(smear(a, k, false), k, true);
    for (let i = 0; i < SIZE; i++) out[i] /= Math.max(w[i], 1e-3);
    return out;
  });
}
const blur = (v: Float32Array, m: Float32Array, sigma: number): Float32Array => blurs([v], m, sigma)[0];

/** Zachte helderheidsverschillen naar rechts (x) en naar beneden (y); weight 0 = hier houdt het kledingstuk op. */
interface Slopes { n: number; x: Float32Array; y: Float32Array; wx: Float32Array; wy: Float32Array }

function halve(s: Slopes): Slopes {
  const n = s.n, h = n >> 1, out: Slopes = { n: h, x: new Float32Array(h * h), y: new Float32Array(h * h), wx: new Float32Array(h * h), wy: new Float32Array(h * h) };
  for (const [g, w, og, ow, along, across] of [[s.x, s.wx, out.x, out.wx, 1, n], [s.y, s.wy, out.y, out.wy, n, 1]] as const) {
    for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) {
      if ((along === 1 ? i : j) === h - 1) continue;
      let sum = 0, all = 0;
      for (let q = 0; q < 2; q++) {
        // Van het midden van dit vak naar het midden van het volgende.
        const p = 2 * j * n + 2 * i + q * across, ok = w[p] * w[p + along] * w[p + 2 * along];
        if (!ok) continue;
        sum += 0.5 * g[p] + g[p + along] + 0.5 * g[p + 2 * along]; all++;
      }
      if (all) { og[j * h + i] = sum / all; ow[j * h + i] = 1; }
    }
  }
  return out;
}

/** Zoekt de kaart waarvan de hellingen het best kloppen: eerst grof, dan steeds fijner. */
function integrate(s: Slopes): Float32Array {
  const { n } = s, z = new Float32Array(n * n);
  if (n > 16) {
    const coarse = integrate(halve(s)), h = n >> 1;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = Math.max(0, Math.min(h - 1.001, x / 2 - 0.25)), v = Math.max(0, Math.min(h - 1.001, y / 2 - 0.25));
      const a = u | 0, b = v | 0, fu = u - a, fv = v - b, o = b * h + a;
      z[y * n + x] = (coarse[o] * (1 - fu) + coarse[o + 1] * fu) * (1 - fv) + (coarse[o + h] * (1 - fu) + coarse[o + h + 1] * fu) * fv;
    }
  }
  const rounds = n > 128 ? 24 : 50, over = n > 128 ? 1.5 : 1.7;
  for (let round = 0; round < rounds; round++) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      let sum = 0, all = 0.002;
      if (x > 0 && s.wx[i - 1]) { sum += z[i - 1] + s.x[i - 1]; all++; }
      if (s.wx[i]) { sum += z[i + 1] - s.x[i]; all++; }
      if (y > 0 && s.wy[i - n]) { sum += z[i - n] + s.y[i - n]; all++; }
      if (s.wy[i]) { sum += z[i + n] - s.y[i]; all++; }
      if (all > 1) z[i] += over * (sum / all - z[i]);
    }
  }
  return z;
}

/** 0-1: herhaalt de structuur zich overal regelmatig, zoals bij ribstof? Kreukels doen dat niet. */
function ribbed(y: Float32Array, m: Float32Array): number {
  const soft = blur(y, m, 2.5), W = 48, L = 12;
  const band = y.map((v, i) => (m[i] ? Math.max(-0.1, Math.min(0.1, v - soft[i])) : 0));
  let best = 0;
  for (const [along, across] of [[1, N], [N, 1]]) {
    const found: number[] = [];
    for (let j = 0; j <= N - W; j += 24) for (let i = 0; i <= N - W; i += 24) {
      // Gemiddeld over stroken van vijf: ruis valt weg, ribbels niet.
      const from = j * N + i, tile = new Float32Array(W * W);
      let inside = 0, mean = 0;
      for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) inside += m[from + b * across + a * along];
      if (inside < W * W * 0.98) continue;
      for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) {
        let s = 0;
        for (let q = -2; q <= 2; q++) s += band[from + Math.max(0, Math.min(W - 1, b + q)) * across + a * along];
        tile[b * W + a] = s / 5; mean += s / 5;
      }
      mean /= W * W;
      let energy = 0;
      for (let p = 0; p < tile.length; p++) { tile[p] -= mean; energy += tile[p] * tile[p]; }
      energy /= W * W;
      if (energy < 0.004 ** 2) { found.push(0); continue; }
      const like: number[] = [];
      for (let lag = 1; lag <= L; lag++) {
        let s = 0;
        for (let b = 0; b < W; b++) for (let a = lag; a < W; a++) s += tile[b * W + a] * tile[b * W + a - lag];
        like.push(s / (W * (W - lag)) / energy);
      }
      let low = 0;
      for (let k = 1; k < 7; k++) if (like[k] < like[low]) low = k;
      found.push(Math.min(-like[low], Math.max(...like.slice(low + 1))));
    }
    if (found.length) best = Math.max(best, found.sort((a, b) => a - b)[found.length >> 1]);
  }
  const t = Math.max(0, Math.min(1, (best - 0.22) / 0.1));
  return t * t * (3 - 2 * t);
}

/** Vult punten zonder gewicht vanuit de dichtstbijzijnde punten met gewicht: eerst grof, dan fijn. */
function spread(v: Float32Array[], w: Float32Array, n = N): void {
  const h = n >> 1, less = new Float32Array(h * h), small = v.map(() => new Float32Array(h * h));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, o = (y >> 1) * h + (x >> 1);
    less[o] += w[i];
    v.forEach((a, k) => small[k][o] += a[i] * w[i]);
  }
  for (let o = 0; o < h * h; o++) {
    if (less[o] > 0) for (const a of small) a[o] /= less[o];
    less[o] = Math.min(1, less[o]);
  }
  if (h > 4) spread(small, less, h);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (w[i] >= 1) continue;
    const u = Math.max(0, Math.min(h - 1.001, x / 2 - 0.25)), t = Math.max(0, Math.min(h - 1.001, y / 2 - 0.25)), a = u | 0, b = t | 0, fu = u - a, ft = t - b, o = b * h + a;
    v.forEach((f, k) => {
      const s = small[k];
      f[i] = f[i] * w[i] + (1 - w[i]) * ((s[o] * (1 - fu) + s[o + 1] * fu) * (1 - ft) + (s[o + h] * (1 - fu) + s[o + h + 1] * fu) * ft);
    });
  }
}

/**
 * 0-1: ligt hier een naad? Een naad is een dun donker lijntje dat gelijkmatig doorloopt, meestal recht naar beneden of
 * opzij. Een vouw wordt langs zijn lengte sterker en zwakker, of buigt af. dark: hoeveel donkerder dan de stof ernaast.
 */
function seams(dark: Float32Array, m: Float32Array): Float32Array {
  const out = new Float32Array(SIZE), WAYS = 16, REACH = 10;
  const step = Array.from({ length: WAYS }, (_, w) => {
    const a = w * Math.PI / WAYS, straight = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    return { at: Array.from({ length: 2 * REACH + 1 }, (_, i) => Math.round(Math.sin(a) * (i - REACH)) * N + Math.round(Math.cos(a) * (i - REACH))), like: straight > 0.95 ? 1 : 0.7 };
  });
  for (let y = REACH; y < N - REACH; y++) for (let x = REACH; x < N - REACH; x++) {
    const i = y * N + x;
    if (!m[i] || dark[i] < 0.012) continue;
    let best = 0;
    for (const { at, like } of step) {
      let low = Infinity;
      for (let part = 0; part < 3 && low > best; part++) {
        let s = 0;
        for (let k = part * 7; k < part * 7 + 7; k++) s += Math.min(0.12, dark[i + at[k]]);
        low = Math.min(low, s / 7 * like);
      }
      if (low > best) best = low;
    }
    out[i] = Math.max(0, Math.min(1, (best - 0.014) / 0.02));
  }
  // Een pixel ernaast hoort er nog bij.
  return blur(out, m, 0.8).map((v) => Math.min(1, v * 1.8));
}

/**
 * Effen stof heeft een kleur. Alles wat lichter, donkerder of warmer is en toch die kleur heeft, is licht, schaduw of een
 * vouw, ook met een scherpe rand: dat gaat eruit. Een rits, knoop of voering heeft een andere kleur, een naad is een dun
 * recht lijntje, en waar veel harde randen bij elkaar staan zit een opdruk. Die krijgen de correctie van de stof eromheen.
 * fix: per kleur de sterkte (logaritme) waarmee elk punt donkerder moet. trust: 0-1, hoe zeker dit gewone stof is.
 */
function level(rgb: Float32Array[], y: Float32Array, m: Float32Array, area: number, rib: number, how: Press, note: (s: string) => void) {
  const order = Array.from(y.keys()).filter((i) => m[i] > 0).sort((a, b) => y[a] - y[b]);
  const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1] ?? 0;
  const soft = blurs(rgb, m, 0.8), sum = soft[0].map((v, i) => v + soft[1][i] + soft[2][i]);
  // Waar staan veel harde randen bij elkaar?
  const hard = new Float32Array(SIZE), sharp = new Float32Array(SIZE), STEP = how.print ? 0.17 : 0.34, HUE = how.print ? 0.04 : 0.07;
  for (const i of order) {
    for (const d of [1, N]) {
      if (!m[i - d] || !m[i + d]) continue;
      let tint = 0;
      for (const c of soft) tint += Math.abs(c[i + d] / (sum[i + d] + 0.12) - c[i - d] / (sum[i - d] + 0.12));
      const jump = Math.abs(y[i + d] - y[i - d]);
      if (jump > STEP || tint > HUE) hard[i] = 1;
      if (jump > 0.45 || tint > 0.1) sharp[i] = 1;
    }
  }
  const busy = blur(hard, m, how.print ? 5 : 4);
  // 0-1: hoe ver is de opdruk weg? Naast een logo is een T-shirt gewoon effen, en mag een diepe vouw er dus ook uit.
  // Loopt het patroon over het hele stuk door, dan is er geen "ernaast".
  const close = how.print ? broad([sharp], m)[0] : undefined, cover = close ? broad([hard], m)[0].filter((v) => v > 0.08).length / area : 0;
  const apart = Math.max(0, Math.min(1, (0.92 - cover) / 0.07)), clear = (i: number) => (close ? Math.max(0, 1 - close[i] / 0.03) * apart : 1);
  const free = (i: number) => { const most = 0.16 + 0.39 * clear(i); return Math.max(0, Math.min(1, (most - busy[i]) / (most * 0.4))); };
  // De eigen kleur: de mediaan van de lichtere helft, waar kleur goed te zien is.
  const calm = order.filter((i) => free(i) > 0.5);
  if (calm.length < area * 0.25) { note(`druk ${(calm.length / area).toFixed(2)}`); return undefined; }
  const bright = calm.slice(Math.floor(calm.length * 0.35), Math.ceil(calm.length * 0.95));
  const tone = soft.map((c) => middle(bright.map((i) => c[i] / (sum[i] + 0.01)))), mid = y[calm[calm.length >> 1]];
  const same = new Float32Array(SIZE);
  let own = 0;
  for (const i of order) {
    let off = 0;
    for (let k = 0; k < 3; k++) off += Math.abs(soft[k][i] - tone[k] * sum[i]);
    const jump = Math.max(0, Math.abs(y[i] - mid) - 0.3 - 0.7 * clear(i)) / (0.2 + 0.2 * clear(i));
    same[i] = Math.exp(-((off / (sum[i] + 0.15) / SAME) ** 4) - jump ** 2) * free(i);
    own += same[i];
  }
  note(`effen ${(own / area).toFixed(2)}`);
  if (own < area * (how.print ? 0.2 : 0.3)) return undefined;
  const lit = calm.slice(calm.length >> 1, Math.ceil(calm.length * 0.85)).filter((i) => same[i] > 0.5);
  if (lit.length < 50) return undefined;
  const now = rgb.map((c) => lit.reduce((s, i) => s + c[i], 0) / lit.length), goal = whiten(now, how.white ?? 0);

  // Drie maten: grote vlakken, vouwen en dunne lijntjes. Per stof gaat er van elk een ander deel uit.
  const even = (sigma: number, of: Float32Array) => blurs(rgb, of, sigma);
  const far = broad(rgb, same), near = even(1.5, same), fine = even(0.6, same);
  const dark = new Float32Array(SIZE), light = (c: Float32Array[], i: number) => Math.log(0.2126 * c[0][i] + 0.7152 * c[1][i] + 0.0722 * c[2][i] + 0.03);
  for (const i of order) dark[i] = light(near, i) - light(fine, i);
  const seam = seams(dark, m), thin = how.thin * (1 - rib), log = (v: number) => Math.log(v + 0.02);
  // Een licht puntje is een knoop, rits of logo; een donker lijntje mag ook een diepere vouw zijn.
  const crease = (v: number) => Math.exp(-((v / (v > 0 ? 0.1 : 0.3)) ** 4));
  const fix = rgb.map((_, k) => {
    const f = new Float32Array(SIZE), base = log(now[k]);
    for (const i of order) {
      if (same[i] === 0) continue;
      const a = log(far[k][i]), b = log(near[k][i]), c = log(fine[k][i]);
      f[i] = Math.max(-1.1, Math.min(0.9, (a - base) * how.broad + (b - a) * how.flat * (1 - rib * 0.6) + (c - b) * thin * (1 - seam[i]) * crease(c - b)));
    }
    return f;
  });
  const trust = same.map((v) => (v > 0.6 ? 1 : v < 0.15 ? 0 : (v - 0.15) / 0.45));
  spread(fix, trust);
  const lift = goal.map((g, k) => log(g) - log(now[k]));
  // De allerdunste vouwtjes zijn smaller dan een punt van dit raster: daar trekt de pixel zelf naar zijn omgeving toe.
  const calmer = { much: trust.map((v, i) => v * thin * 0.7 * (1 - seam[i])), mean: fine };
  return { fix, trust, lift, calmer };
}

/** Heel vaag (over ruim een tiende van het stuk), met gewicht. Op een kwart van de maat: dat scheelt veel rekentijd. */
function broad(v: Float32Array[], w: Float32Array): Float32Array[] {
  const Q = N >> 2, less = new Float32Array(Q * Q);
  for (let i = 0; i < SIZE; i++) less[(i >> 10) * Q + ((i & (N - 1)) >> 2)] += w[i];
  return v.map((a) => {
    let c = new Float32Array(Q * Q), d = less;
    for (let i = 0; i < SIZE; i++) c[(i >> 10) * Q + ((i & (N - 1)) >> 2)] += a[i] * w[i];
    for (const step of [1, Q]) {
      const c2 = new Float32Array(Q * Q), d2 = new Float32Array(Q * Q);
      for (let i = 0; i < Q * Q; i++) {
        const at = step === 1 ? i % Q : (i / Q) | 0;
        for (let k = -Math.min(7, at); k <= Math.min(7, Q - 1 - at); k++) { const g = Math.exp(-k * k / 15), j = i + k * step; c2[i] += c[j] * g; d2[i] += d[j] * g; }
      }
      c = c2; d = d2;
    }
    const out = new Float32Array(SIZE);
    for (let i = 0; i < SIZE; i++) {
      if (!w[i]) continue;
      const x = Math.max(0, Math.min(Q - 1.001, (i & (N - 1)) / 4 - 0.375)), y = Math.max(0, Math.min(Q - 1.001, (i >> 8) / 4 - 0.375)), p = x | 0, q = y | 0, o = q * Q + p;
      const mix = (m: Float32Array) => (m[o] * (1 - x + p) + m[o + 1] * (x - p)) * (1 - y + q) + (m[o + Q] * (1 - x + p) + m[o + Q + 1] * (x - p)) * (y - q);
      out[i] = mix(c) / Math.max(1e-3, mix(d));
    }
    return out;
  });
}

/** Witte stof is op een foto vaak grijs, geel of blauw; een beetje terug naar echt wit. */
function whiten(c: number[], sure: number): number[] {
  const light = (c[0] + c[1] + c[2]) / 3, tint = Math.max(...c) - Math.min(...c);
  const much = sure * Math.max(0, Math.min(1, (0.2 - tint) / 0.08)) * Math.max(0, Math.min(1, (light - 0.4) / 0.15));
  return c.map((v, k) => v + ([0.93, 0.925, 0.91][k] - v) * 0.8 * much);
}

/** pixels: rood, groen, blauw, doorzichtigheid; wordt ter plekke gestreken. stride: bytes voor elke regel. */
export function iron(pixels: Uint8Array, width: number, height: number, stride = 0, how: Press = care(null), note: (s: string) => void = () => {}) {
  const scale = Math.max(width, height) / N, line = stride + width * 4;
  const left = (N - width / scale) / 2, top = (N - height / scale) / 2;

  // Verkleinen: kreukels zijn groot genoeg om op 256 punten te zien.
  const rgb = [0, 1, 2].map(() => new Float32Array(SIZE)), m = new Float32Array(SIZE), y = new Float32Array(SIZE);
  const step = Math.max(1, Math.floor(scale / 2));
  let area = 0;
  for (let j = 0; j < N; j++) {
    if (j + 1 <= top || j >= N - top) continue;
    const y0 = Math.max(0, Math.round((j - top) * scale)), y1 = Math.min(height, Math.max(y0 + 1, Math.round((j + 1 - top) * scale)));
    for (let i = 0; i < N; i++) {
      if (i + 1 <= left || i >= N - left) continue;
      const x0 = Math.max(0, Math.round((i - left) * scale)), x1 = Math.min(width, Math.max(x0 + 1, Math.round((i + 1 - left) * scale)));
      let r = 0, g = 0, b = 0, a = 0, c = 0;
      for (let q = y0; q < y1; q += step) for (let p = x0; p < x1; p += step) {
        const o = q * line + stride + p * 4, w = pixels[o + 3];
        r += pixels[o] * w; g += pixels[o + 1] * w; b += pixels[o + 2] * w; a += w; c++;
      }
      if (c === 0 || a / c < 128) continue;
      const at = j * N + i;
      m[at] = 1; area++;
      rgb[0][at] = r / a / 255; rgb[1][at] = g / a / 255; rgb[2][at] = b / a / 255;
      y[at] = Math.log(0.2126 * rgb[0][at] + 0.7152 * rgb[1][at] + 0.0722 * rgb[2][at] + 0.03);
    }
  }
  if (area < 500) return;

  const rib = ribbed(y, m), even = level(rgb, y, m, area, rib, how, note);
  if (even && !how.print) return press(pixels, width, height, stride, even.fix.map((f, k) => f.map((v) => v - even.lift[k])), m, even.calmer);

  // Kleur los van helderheid; in het donker is kleur vooral ruis en telt die minder.
  const calm = blurs(rgb, m, 0.8);
  for (let i = 0; i < SIZE; i++) {
    const sum = calm[0][i] + calm[1][i] + calm[2][i] + 0.12;
    calm[0][i] /= sum; calm[1][i] /= sum; calm[2][i] /= sum;
  }
  const slopes: Slopes = { n: N, x: new Float32Array(SIZE), y: new Float32Array(SIZE), wx: new Float32Array(SIZE), wy: new Float32Array(SIZE) };
  for (const [g, w, d] of [[slopes.x, slopes.wx, 1], [slopes.y, slopes.wy, N]] as const) {
    for (let i = 0; i < SIZE; i++) {
      const at = d === 1 ? i & (N - 1) : i >> 8;
      if (at === N - 1 || !m[i] || !m[i + d]) continue;
      w[i] = 1;
      let tint = 0;
      if (at > 0 && at < N - 2) for (const c of calm) tint += Math.abs(c[i + 2 * d] - c[i - d]);
      const diff = y[i + d] - y[i];
      g[i] = diff * Math.exp(-((diff / STEP) ** 4) - (tint / TINT) ** 4);
    }
  }
  const shade = integrate(slopes);
  if (rib > 0) {
    const broad = blur(shade, m, 4);
    for (let i = 0; i < SIZE; i++) shade[i] += rib * (broad[i] - shade[i]);
  }
  // De belichte stof is de echte kleur, niet het gemiddelde met alle schaduw erbij.
  const sorted = shade.filter((_, i) => m[i] > 0).sort(), lit = sorted[Math.floor(sorted.length * 0.62)];
  const flat = new Float32Array(SIZE), fix = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) flat[i] = y[i] - shade[i];
  const around = blur(flat, m, 1.5);
  for (let i = 0; i < SIZE; i++) {
    if (!m[i]) continue;
    const thin = flat[i] - around[i];
    fix[i] = Math.max(-LIMIT, Math.min(LIMIT, (shade[i] - lit) * (1 - REST) + thin * THIN_OFF * (1 - rib) * Math.exp(-((thin / THIN) ** 2))));
  }
  if (!even) return press(pixels, width, height, stride, [fix], m);
  // Een opdruk op effen stof: de stof strak, en bij de opdruk alleen de zachte schaduw eruit.
  const plain = blur(even.trust, m, 2.5);
  press(pixels, width, height, stride, even.fix.map((f, k) => f.map((v, i) => v * plain[i] + fix[i] * (1 - plain[i]) - even.lift[k])), m, even.calmer);
}

/** Maakt elke pixel lichter of donkerder volgens de kaart: een voor alle kleuren, of een per kleur. */
function press(pixels: Uint8Array, width: number, height: number, stride: number, fix: Float32Array[], m: Float32Array, calmer?: { much: Float32Array; mean: Float32Array[] }) {
  const scale = Math.max(width, height) / N, line = stride + width * 4;
  const left = (N - width / scale) / 2, top = (N - height / scale) / 2;
  // Ook net buiten het stuk iets invullen, anders krijgt de rand een lijntje.
  blurs(fix, m, 1.5).forEach((wide, k) => {
    for (let i = 0; i < SIZE; i++) if (!m[i]) fix[k][i] = wide[i];
  });
  // De e-macht per rasterpunt in plaats van per pixel: scheelt de helft van de rekentijd en is niet te zien.
  const many = fix.map((g) => g.map((v) => Math.exp(-v))), one = many.length === 1, F = [many[0], many[one ? 0 : 1], many[one ? 0 : 2]];
  const much = calmer?.much, mean = calmer?.mean;
  for (let q = 0; q < height; q++) {
    const v = Math.min(N - 1, Math.max(0, (q + 0.5) / scale + top - 0.5)), v0 = Math.min(N - 2, v | 0), fv = v - v0;
    for (let p = 0; p < width; p++) {
      const o = q * line + stride + p * 4;
      if (pixels[o + 3] === 0) continue;
      const u = Math.min(N - 1, Math.max(0, (p + 0.5) / scale + left - 0.5)), u0 = Math.min(N - 2, u | 0), fu = u - u0, at = v0 * N + u0;
      const w0 = (1 - fu) * (1 - fv), w1 = fu * (1 - fv), w2 = (1 - fu) * fv, w3 = fu * fv;
      const mix = (g: Float32Array) => g[at] * w0 + g[at + 1] * w1 + g[at + N] * w2 + g[at + N + 1] * w3;
      let r = pixels[o], g = pixels[o + 1], b = pixels[o + 2];
      if (much && mean && much[at] > 0.02) {
        const mg = mix(mean[1]) * 255;
        // Steekt de pixel er echt uit, dan is het een knoopje of een letter.
        const out = (g + 6) / (mg + 6), far = out > 1 ? Math.log(out) / 0.09 : Math.log(out) / 0.2, w = far * far < 0.09 ? much[at] : much[at] * Math.exp(-(far * far * far * far));
        r += (mix(mean[0]) * 255 - r) * w; g += (mg - g) * w; b += (mix(mean[2]) * 255 - b) * w;
      }
      const f0 = mix(F[0]);
      r *= f0; g *= one ? f0 : mix(F[1]); b *= one ? f0 : mix(F[2]);
      // Niet voorbij wit: dan zou de kleur verschuiven.
      const top = Math.max(r, g, b), most = top > 255 ? 255 / top : 1;
      pixels[o] = r * most; pixels[o + 1] = g * most; pixels[o + 2] = b * most;
    }
  }
}
