// Een winkelfoto heeft bijna altijd een egale achtergrond. Dan weten we precies wat achtergrond is: alles wat vanaf de
// rand van de foto te bereiken is zonder van kleur te veranderen. Het netwerk mist soms witte strepen of een zool op wit;
// die komen hiermee terug, en restjes achtergrond langs de rand gaan eraf.
import type { Pixels } from "./image.ts";
import type { Mask } from "./net.ts";

const SAME = 9, EDGE = 14;

/** fill: ook toevoegen wat het netwerk miste. Alleen bij schoenen en tassen: bij kleding zou dat ook een arm of hanger kunnen zijn. */
export function onPlain(photo: Pixels, mask: Mask, fill: boolean): Mask {
  const n = mask.n, scale = Math.max(photo.width, photo.height) / n, left = (n - photo.width / scale) / 2, top = (n - photo.height / scale) / 2;
  const x0 = Math.ceil(left), x1 = Math.floor(n - left) - 1, y0 = Math.ceil(top), y1 = Math.floor(n - top) - 1;
  const rgb = new Uint8Array(n * n * 3);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    let r = 0, g = 0, b = 0;
    for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const p = (Math.min(photo.height - 1, ((y + v - top) * scale) | 0) * photo.width + Math.min(photo.width - 1, ((x + u - left) * scale) | 0)) * 3;
      r += photo.data[p]; g += photo.data[p + 1]; b += photo.data[p + 2];
    }
    const i = (y * n + x) * 3;
    rgb[i] = r / 4; rgb[i + 1] = g / 4; rgb[i + 2] = b / 4;
  }
  const rim: number[] = [];
  for (let x = x0; x <= x1; x++) rim.push(y0 * n + x, y1 * n + x);
  for (let y = y0; y <= y1; y++) rim.push(y * n + x0, y * n + x1);
  const back = [0, 1, 2].map((k) => rim.map((i) => rgb[i * 3 + k]).sort((a, b) => a - b)[rim.length >> 1]);
  const off = (i: number) => Math.max(Math.abs(rgb[i * 3] - back[0]), Math.abs(rgb[i * 3 + 1] - back[1]), Math.abs(rgb[i * 3 + 2] - back[2]));
  if (rim.filter((i) => off(i) < EDGE).length < rim.length * 0.92) return mask;

  // Vanaf de rand naar binnen lopen.
  const out = new Uint8Array(n * n), todo = rim.filter((i) => off(i) < SAME);
  for (const i of todo) out[i] = 1;
  while (todo.length) {
    const i = todo.pop()!, x = i % n, y = (i / n) | 0;
    for (const [j, ok] of [[i - 1, x > x0], [i + 1, x < x1], [i - n, y > y0], [i + n, y < y1]] as const) {
      if (ok && !out[j] && off(j) < SAME) { out[j] = 1; todo.push(j); }
    }
  }
  const data = mask.data.slice();
  for (let i = 0; i < data.length; i++) if (out[i] && data[i] < 1.5) data[i] = Math.min(data[i], -3);
  if (!fill) return { data, n };

  // Wat overblijft en vastzit aan het stuk, hoort erbij. Een zachte grijze schaduw niet.
  const shadow = (i: number) => {
    const d = [0, 1, 2].map((k) => back[k] - rgb[i * 3 + k]);
    return Math.max(...d) < 60 && Math.max(...d) - Math.min(...d) < 10 && Math.min(...d) > -3;
  };
  const seen = new Uint8Array(n * n), extra: number[] = [];
  let area = 0;
  const queue: number[] = [];
  for (let i = 0; i < data.length; i++) if (data[i] > 0) { area++; seen[i] = 1; queue.push(i); }
  while (queue.length) {
    const i = queue.pop()!, x = i % n, y = (i / n) | 0;
    for (const [j, ok] of [[i - 1, x > x0], [i + 1, x < x1], [i - n, y > y0], [i + n, y < y1]] as const) {
      if (!ok || seen[j] || out[j]) continue;
      seen[j] = 1;
      if (shadow(j)) continue;
      extra.push(j); queue.push(j);
    }
  }
  // Komt er te veel bij, dan is het geen gemiste streep maar een been.
  if (extra.length < area * 0.6) for (const i of extra) data[i] = 3;
  return { data, n };
}
