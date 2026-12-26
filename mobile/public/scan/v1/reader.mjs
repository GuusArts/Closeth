// Leest tekst van een foto, helemaal op het toestel zelf.
//
// Twee kleine netwerken van PaddleOCR (PP-OCRv6 tiny, Apache-2.0) doen het werk: het eerste kleurt in waar tekst staat,
// het tweede leest een rechtgezette regel. Alles daartussen (vlekken zoeken, de schuine rechthoek eromheen, rechtzetten)
// staat hieronder. Een beeld is { data: RGBA, width, height }, zoals een canvas dat geeft.

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
const LINE = 48;
/** Vanaf hier telt een punt als tekst, en zo zeker moet een hele vlek zijn. */
const INK = 0.25, SURE = 0.5;
/** Het netwerk kleurt de kern van de letters in; de regel zelf is zoveel ruimer. */
const GROW = 1.5;

/** Verkleint door te middelen, anders vallen dunne letters weg. Geeft kanalen als BGR, want zo is het netwerk geleerd. */
function shrinkTo(img, w, h) {
  const { data, width, height } = img, out = new Float32Array(3 * w * h), n = w * h, sx = width / w, sy = height / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.min(height, Math.floor((y + 1) * sy)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.min(width, Math.floor((x + 1) * sx)));
      let r = 0, g = 0, b = 0, c = 0;
      for (let v = y0; v < y1; v++) for (let u = x0, i = (v * width + x0) * 4; u < x1; u++, i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; c++; }
      const at = y * w + x;
      out[at] = (b / c / 255 - MEAN[0]) / STD[0];
      out[at + n] = (g / c / 255 - MEAN[1]) / STD[1];
      out[at + 2 * n] = (r / c / 255 - MEAN[2]) / STD[2];
    }
  }
  return out;
}

/** De kleinste rechthoek om een wolk punten, hoe schuin die ook ligt. */
function tightBox(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (list) => {
    const s = [];
    for (const p of list) { while (s.length > 1 && turn(s[s.length - 2], s[s.length - 1], p) <= 0) s.pop(); s.push(p); }
    s.pop();
    return s;
  };
  const hull = [...half(pts), ...half([...pts].reverse())];
  if (hull.length < 3) return undefined;
  let best;
  for (let i = 0; i < hull.length; i++) {
    const [ax, ay] = hull[i], [bx, by] = hull[(i + 1) % hull.length], d = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / d, uy = (by - ay) / d;
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const [x, y] of hull) { const p = x * ux + y * uy, q = -x * uy + y * ux; if (p < l) l = p; if (p > r) r = p; if (q < t) t = q; if (q > b) b = q; }
    const area = (r - l) * (b - t);
    if (!best || area < best.area) best = { area, ux, uy, w: r - l, h: b - t, cx: ((l + r) / 2) * ux - ((t + b) / 2) * uy, cy: ((l + r) / 2) * uy + ((t + b) / 2) * ux };
  }
  // De lange kant is de leesrichting, van links naar rechts.
  if (best.h > best.w) { [best.w, best.h] = [best.h, best.w]; [best.ux, best.uy] = [-best.uy, best.ux]; }
  if (best.ux < 0 || (Math.abs(best.ux) < 1e-6 && best.uy < 0)) { best.ux = -best.ux; best.uy = -best.uy; }
  return best;
}

function blobs(map, w, h) {
  const seen = new Uint8Array(w * h), stack = [], out = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || map[s] < INK) continue;
    seen[s] = 1; stack.push(s);
    const edge = [];
    let sum = 0, n = 0;
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w;
      sum += map[p]; n++;
      let rim = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = x + dx, b = y + dy, q = b * w + a;
        if (a < 0 || b < 0 || a >= w || b >= h || map[q] < INK) rim = true;
        else if (!seen[q]) { seen[q] = 1; stack.push(q); }
      }
      if (rim) edge.push([x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]);
    }
    if (n < 12 || sum / n < SURE) continue;
    const box = tightBox(edge);
    if (!box || box.h < 3) continue;
    const more = (box.w * box.h * GROW) / (2 * (box.w + box.h));
    out.push({ ...box, w: box.w + 2 * more, h: box.h + 2 * more, sure: sum / n });
  }
  return out;
}

/** Zet een schuine regel recht, op de hoogte die het leesnetwerk wil. flip: ondersteboven. */
function straighten(img, box, flip) {
  const { data, width, height } = img, w = Math.max(16, Math.min(1200, Math.round((box.w / box.h) * LINE))), out = new Float32Array(3 * w * LINE), n = w * LINE;
  const s = flip ? -1 : 1, ux = box.ux * s, uy = box.uy * s, kx = box.w / w, ky = box.h / LINE, taps = Math.max(1, Math.min(4, Math.round(ky)));
  for (let y = 0; y < LINE; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let t = 0; t < taps; t++) {
      const p = (x + 0.5) * kx - box.w / 2, q = (y + (t + 0.5) / taps) * ky - box.h / 2;
      const fx = Math.max(0, Math.min(width - 1.001, box.cx + p * ux - q * uy - 0.5)), fy = Math.max(0, Math.min(height - 1.001, box.cy + p * uy + q * ux - 0.5));
      const x0 = fx | 0, y0 = fy | 0, a = fx - x0, c = fy - y0, i = (y0 * width + x0) * 4, j = i + 4, k = i + width * 4, l = k + 4;
      const wi = (1 - a) * (1 - c), wj = a * (1 - c), wk = (1 - a) * c, wl = a * c;
      r += data[i] * wi + data[j] * wj + data[k] * wk + data[l] * wl;
      g += data[i + 1] * wi + data[j + 1] * wj + data[k + 1] * wk + data[l + 1] * wl;
      b += data[i + 2] * wi + data[j + 2] * wj + data[k + 2] * wk + data[l + 2] * wl;
    }
    const at = y * w + x;
    out[at] = b / taps / 127.5 - 1; out[at + n] = g / taps / 127.5 - 1; out[at + 2 * n] = r / taps / 127.5 - 1;
  }
  return { out, w };
}

/** ort: onnxruntime-web. find, read: de twee netwerken. words: het lijstje tekens, een per regel. */
export async function makeReader(ort, { find, read, words }) {
  const opts = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
  const [finder, liner] = [await ort.InferenceSession.create(find, opts), await ort.InferenceSession.create(read, opts)];
  const list = words.replace(/\r/g, "").replace(/\n$/, "").split("\n"), signs = list[0].trim() && list[0] !== "blank" ? ["", ...list, " "] : [...list, " "];

  async function line(img, box, flip) {
    const { out, w } = straighten(img, box, flip);
    const res = await liner.run({ [liner.inputNames[0]]: new ort.Tensor("float32", out, [1, 3, LINE, w]) }), t = res[liner.outputNames[0]], [, steps, kinds] = t.dims, d = t.data;
    let text = "", sure = 0, n = 0, last = 0;
    for (let s = 0; s < steps; s++) {
      let k = 0, top = -Infinity;
      for (let c = 0, i = s * kinds; c < kinds; c++, i++) if (d[i] > top) { top = d[i]; k = c; }
      if (k && k !== last) { text += signs[k] ?? ""; sure += top; n++; }
      last = k;
    }
    return { text: text.trim(), sure: n ? sure / n : 0 };
  }

  /** Alle regels, van boven naar beneden. side: hoe groot het beeld is waarin we tekst zoeken. */
  return async function readText(img, { side = 736, most = 40, floor = 0.6 } = {}) {
    const k = Math.min(1, side / Math.max(img.width, img.height)), w = Math.max(32, Math.round((img.width * k) / 32) * 32), h = Math.max(32, Math.round((img.height * k) / 32) * 32);
    const res = await finder.run({ [finder.inputNames[0]]: new ort.Tensor("float32", shrinkTo(img, w, h), [1, 3, h, w]) });
    const kx = img.width / w, ky = img.height / h, found = blobs(res[finder.outputNames[0]].data, w, h).map((b) => ({ ...b, cx: b.cx * kx, cy: b.cy * ky, w: b.w * Math.hypot(b.ux * kx, b.uy * ky), h: b.h * Math.hypot(b.uy * kx, b.ux * ky) }));
    const lines = [];
    let up = 0, down = 0;
    for (const box of found.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, most)) {
      // Hangt het label ondersteboven, dan lezen we de rest ook zo.
      const first = down > up + 1;
      let got = await line(img, box, first), flip = first;
      if (got.sure < 0.88) { const other = await line(img, box, !first); if (other.sure > got.sure + 0.03) { got = other; flip = !first; } }
      if (got.sure > 0.88 && got.text.length > 3) flip ? down++ : up++;
      if (got.sure >= floor && got.text) lines.push({ ...got, flip, x: box.cx, y: box.cy, w: box.w, h: box.h, ux: flip ? -box.ux : box.ux, uy: flip ? -box.uy : box.uy });
    }
    return lines;
  };
}
