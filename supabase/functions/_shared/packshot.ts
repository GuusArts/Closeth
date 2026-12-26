// Kiest uit de foto's van een winkel de foto waar het kledingstuk los op staat.
//
// Een winkel zet er vaak zes neer: op een model, van achteren, een close-up van de stof, een andere kleur. Voor de
// uitsnede en voor 3D is er maar een goed: het stuk alleen, op een rustige achtergrond. Dat is aan een heel klein
// plaatje al te zien, dus dit kost bijna geen rekentijd.
import type { Pixels } from "./cnn/image.ts";

export interface Shot {
  /** 0-1: staat het stuk hier los en helemaal op? */
  clean: number;
  /** De kleur in het midden, om een andere kleurvariant te herkennen. */
  tone: number[];
  /** Waar het stuk staat, met wat lucht eromheen: links, boven, rechts en onder als deel van de foto. */
  box: [number, number, number, number];
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1] ?? 0;

/** Huid is warm en niet te fel; een beige trui ook, daarom telt het alleen als het een klein deel van het beeld is. */
function skin(r: number, g: number, b: number): boolean {
  const most = Math.max(r, g, b), least = Math.min(r, g, b);
  return r > 80 && r > g && g > b && r - g > 12 && r - g < 90 && most - least > 28 && most - least < 150 && b > 35 && (g - b) < (r - b) * 0.75;
}

export function judgeShot({ width: w, height: h, data }: Pixels): Shot {
  const at = (x: number, y: number) => { const i = (y * w + x) * 3; return [data[i], data[i + 1], data[i + 2]]; };
  const rim: number[][] = [];
  for (let x = 0; x < w; x++) for (const y of [0, 1, h - 2, h - 1]) rim.push(at(x, y));
  for (let y = 2; y < h - 2; y++) for (const x of [0, 1, w - 2, w - 1]) rim.push(at(x, y));
  const back = [0, 1, 2].map((k) => middle(rim.map((p) => p[k])));
  const far = (p: number[]) => Math.max(...p.map((v, k) => Math.abs(v - back[k])));
  // Loopt het stuk (of een been, of een arm) tot aan de rand, dan staat het er niet helemaal op.
  const touch = rim.filter((p) => far(p) > 26).length / rim.length;

  let area = 0, warm = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = at(x, y);
    if (far(p) < 14) continue;
    area++;
    if (skin(p[0], p[1], p[2])) warm++;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  // Voor het kader telt ook wat amper van de achtergrond verschilt: een witte mouw op wit mag er niet af vallen.
  const cols = new Uint16Array(w), rows = new Uint16Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (far(at(x, y)) >= 5) { cols[x]++; rows[y]++; }
  const ends = (count: Uint16Array) => {
    const n = count.length, first = count.findIndex((v) => v > 1), last = count.findLastIndex((v) => v > 1), air = 0.05 * n;
    return first < 0 ? [0, 1] : [Math.max(0, (first - air) / n), Math.min(1, (last + 1 + air) / n)];
  };
  const [left, right] = ends(cols), [top, bottom] = ends(rows);

  const core: number[][] = [];
  for (let y = Math.round(h * 0.38); y < h * 0.62; y++) for (let x = Math.round(w * 0.38); x < w * 0.62; x++) core.push(at(x, y));
  const tone = [0, 1, 2].map((k) => middle(core.map((p) => p[k])));

  const share = warm / Math.max(1, area), body = share > 0.55 ? 0 : clamp(share / 0.09);
  const slim = area ? (y1 - y0) / Math.max(1, x1 - x0) : 9;
  // Een heel mens is lang en smal; een broek ook, maar daar zit geen huid bij.
  const whole = slim > 2.1 ? clamp(share / 0.03) : 0;
  const size = clamp((area / (w * h) - 0.04) / 0.1);
  return { clean: Math.round(clamp(1 - touch * 3.2) * (1 - 0.6 * body) * (1 - 0.5 * whole) * (0.4 + 0.6 * size) * 100) / 100, tone, box: [left, top, right, bottom] };
}

/** Hoe ver liggen twee kleuren uit elkaar? 0 is gelijk, boven 1 is het echt een andere kleur. */
export function apart(a: number[], b: number[]): number {
  const light = (c: number[]) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], la = light(a), lb = light(b);
  const tint = a.reduce((s, v, k) => s + Math.abs((v - la) - (b[k] - lb)), 0);
  return tint / 60 + Math.abs(la - lb) / 110;
}
