// Van JPEG naar het vierkante, genormaliseerde beeld dat het netwerk verwacht.
import { jpeg } from "../deps.ts";
import { spec } from "./net.ts";

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

export interface Pixels { width: number; height: number; data: Uint8Array }

export function decode(bytes: Uint8Array): Pixels {
  return jpeg.decode(bytes, { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 200 });
}

/** Verkleint met oppervlaktegemiddelde en vult aan tot een vierkant met de gemiddelde kleur. */
export function toInput(img: Pixels): Float32Array {
  const n = spec.input, scale = n / Math.max(img.width, img.height);
  const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
  const left = (n - w) >> 1, top = (n - h) >> 1;
  const sum = new Float64Array(3), out = new Float32Array(3 * n * n);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * img.height / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * img.height / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * img.width / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * img.width / w));
      let r = 0, g = 0, b = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let i = (yy * img.width + x0) * 3, e = (yy * img.width + x1) * 3; i < e; i += 3) {
          r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2];
        }
      }
      const area = (y1 - y0) * (x1 - x0), at = (y + top) * n + x + left;
      [r, g, b].forEach((v, c) => { sum[c] += v / area; out[c * n * n + at] = v / area; });
    }
  }
  for (let c = 0; c < 3; c++) {
    const mean = sum[c] / (w * h);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = c * n * n + y * n + x;
        const inside = y >= top && y < top + h && x >= left && x < left + w;
        out[i] = ((inside ? out[i] : mean) / 255 - MEAN[c]) / STD[c];
      }
    }
  }
  return out;
}
