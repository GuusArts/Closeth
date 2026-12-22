// Strijkt een uitgeknipt kledingstuk: haalt kreukels en schaduwen eruit.
//
// Een kreukel maakt stof geleidelijk lichter of donkerder, maar verandert de kleur niet. Een
// opdruk, streep of naad is een harde stap, of een andere kleur. We verzamelen dus alleen de
// zachte helderheidsverschillen, maken daar een schaduwkaart van en delen die eruit.
// Ribstof en breisels wisselen ook zacht, maar regelmatig; die structuur blijft staan.
// De gewone foto blijft altijd bewaard.

const N = 256, SIZE = N * N;
const STEP = 0.13;    // grotere helderheidsstap tussen twee punten: opdruk of naad
const TINT = 0.022;   // groter kleurverschil: een andere kleur stof
const REST = 0.1;     // een tiende van de vorm blijft, anders lijkt het van karton
const THIN = 0.05, THIN_OFF = 0.55; // haardunne vouwresten: hoe zwak, en hoeveel ervan weg
const LIMIT = 0.8;

/** Vaag met gewicht, zodat de lege achtergrond niet meetelt. */
function blur(v: Float32Array, m: Float32Array, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 2.5), k = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  let a = new Float32Array(SIZE), w = m;
  for (let i = 0; i < SIZE; i++) a[i] = v[i] * m[i];
  for (const step of [1, N]) {
    const a2 = new Float32Array(SIZE), w2 = new Float32Array(SIZE);
    for (let i = 0; i < SIZE; i++) {
      const at = step === 1 ? i & (N - 1) : i >> 8;
      let sa = 0, sw = 0;
      for (let d = -Math.min(r, at), e = Math.min(r, N - 1 - at); d <= e; d++) {
        const c = k[d + r], j = i + d * step;
        sa += a[j] * c; sw += w[j] * c;
      }
      a2[i] = sa; w2[i] = sw;
    }
    a = a2; w = w2;
  }
  for (let i = 0; i < SIZE; i++) a[i] /= Math.max(w[i], 1e-3);
  return a;
}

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

/** pixels: rood, groen, blauw, doorzichtigheid; wordt ter plekke gestreken. stride: bytes voor elke regel. */
export function iron(pixels: Uint8Array, width: number, height: number, stride = 0) {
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

  // Kleur los van helderheid; in het donker is kleur vooral ruis en telt die minder.
  const calm = rgb.map((c) => blur(c, m, 0.8));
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
  const shade = integrate(slopes), rib = ribbed(y, m);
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
  // Ook net buiten het stuk iets invullen, anders krijgt de rand een lijntje.
  const wide = blur(fix, m, 1.5);
  for (let i = 0; i < SIZE; i++) if (!m[i]) fix[i] = wide[i];

  for (let q = 0; q < height; q++) {
    const v = Math.min(N - 1, Math.max(0, (q + 0.5) / scale + top - 0.5)), v0 = Math.min(N - 2, v | 0), fv = v - v0;
    for (let p = 0; p < width; p++) {
      const o = q * line + stride + p * 4;
      if (pixels[o + 3] === 0) continue;
      const u = Math.min(N - 1, Math.max(0, (p + 0.5) / scale + left - 0.5)), u0 = Math.min(N - 2, u | 0), fu = u - u0, at = v0 * N + u0;
      let f = Math.exp(-((fix[at] * (1 - fu) + fix[at + 1] * fu) * (1 - fv) + (fix[at + N] * (1 - fu) + fix[at + N + 1] * fu) * fv));
      // Niet voorbij wit: dan zou de kleur verschuiven.
      f = Math.min(f, 255 / Math.max(1, pixels[o], pixels[o + 1], pixels[o + 2]));
      pixels[o] *= f; pixels[o + 1] *= f; pixels[o + 2] *= f;
    }
  }
}
