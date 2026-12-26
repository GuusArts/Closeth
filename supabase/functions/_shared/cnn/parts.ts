// Welk stuk op de foto bedoel je? Op een foto van een schoen aan je voet staan ook je broek en je sok.
//
// Een eigen netwerk (kinds.ts) zegt per punt welk soort kleding daar zit. Hier maken we daar losse stukken van en
// kiezen we er een: het stuk dat er het meest helemaal op staat. Een broek die aan twee kanten van de foto af loopt,
// was niet wat je wilde laten zien.
import type { Pixels } from "./image.ts";
import type { Mask } from "./net.ts";

/** In de volgorde van de uitgangen van het netwerk (ml/part_views.py). */
export const PARTS = ["niets", "boven", "jas", "jurk", "onder", "schoen", "sok", "tas", "hoofd", "overig"] as const;
export type Piece = Exclude<(typeof PARTS)[number], "niets">;
export const isPiece = (v: unknown): v is Piece => typeof v === "string" && v !== "niets" && (PARTS as readonly string[]).includes(v);

/** Stukken voor je bovenlijf lijken op elkaar; het netwerk haalt ze soms door elkaar. */
const UPPER: Piece[] = ["boven", "jas", "jurk"];
/** Twijfel tussen deze soorten is geen twijfel over waar het stuk zit (nummers uit PARTS). */
const SAME: Record<number, number[]> = { 1: [2, 3], 2: [1, 3], 3: [1, 2, 4], 4: [3] };
/** Een riem of een sok is zelden waar de foto om begonnen was. */
const LIKELY: Record<Piece, number> = { boven: 1, jas: 1, jurk: 1, onder: 1, schoen: 1, sok: 0.55, tas: 0.9, hoofd: 0.8, overig: 0.35 };

export interface Box { x: number; y: number; w: number; h: number }
export interface Found {
  piece: Piece;
  /** Deel van de foto. */
  area: number;
  /** Hoe waarschijnlijk het om dit stuk ging. */
  weight: number;
  /** Twijfelt het netwerk over het soort, dan telt het stuk mee als "iets anders", maar kiezen we het niet zelf. */
  clear: boolean;
  /** Van veraf lijkt een dikke schoen soms half een tas. Dan is het een van deze twee; van dichtbij is dat te zien (settle). */
  doubt?: Piece;
  /** De punten van dit stuk, op de maat van kinds. */
  on: Uint8Array;
}

/** Waar de foto ligt in het vierkant waar het netwerk naar keek. */
export function frame(photo: { width: number; height: number }, n: number) {
  const scale = Math.max(photo.width, photo.height) / n, left = (n - photo.width / scale) / 2, top = (n - photo.height / scale) / 2;
  return { scale, left, top, x0: Math.ceil(left), y0: Math.ceil(top), x1: Math.floor(n - left) - 1, y1: Math.floor(n - top) - 1 };
}

/** Aaneengesloten vlakken binnen een soort, het grootste eerst. */
function blobs(on: (i: number) => boolean, n: number): number[][] {
  const seen = new Uint8Array(n * n), out: number[][] = [];
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || !on(s)) continue;
    const blob = [s];
    seen[s] = 1;
    for (let k = 0; k < blob.length; k++) {
      const p = blob[k], x = p % n;
      for (const q of [x > 0 ? p - 1 : -1, x < n - 1 ? p + 1 : -1, p - n, p + n]) {
        if (q >= 0 && q < seen.length && !seen[q] && on(q)) { seen[q] = 1; blob.push(q); }
      }
    }
    out.push(blob);
  }
  return out.sort((a, b) => b.length - a.length);
}

/** Ligt dit punt van het kaartje van n bij n binnen de omtrek van het losse stuk? */
const covers = (mask: Mask, i: number, n: number): boolean => mask.data[Math.floor(((Math.floor(i / n) + 0.5) * mask.n) / n) * mask.n + Math.floor((((i % n) + 0.5) * mask.n) / n)] > 0;

/** Alle stukken op de foto, het waarschijnlijkste eerst. outline: de omtrek van het uitknipnetwerk (scissors.ts). */
export function findPieces(photo: { width: number; height: number }, { data: kinds, n }: Mask, outline: Mask): Found[] {
  const size = n * n, f = frame(photo, n), all = (f.x1 - f.x0 + 1) * (f.y1 - f.y0 + 1), kind = new Uint8Array(size), sure = new Float32Array(size), count = new Array(PARTS.length).fill(0);
  for (let y = f.y0; y <= f.y1; y++) {
    for (let x = f.x0; x <= f.x1; x++) {
      const i = y * n + x;
      let best = 0, sum = 0;
      for (let k = 1; k < PARTS.length; k++) if (kinds[k * size + i] > kinds[best * size + i]) best = k;
      let same = 0;
      for (let k = 0; k < PARTS.length; k++) {
        const v = Math.exp(kinds[k * size + i] - kinds[best * size + i]);
        sum += v;
        if (k === best || (SAME[best]?.includes(k))) same += v;
      }
      kind[i] = best;
      sure[i] = same / sum;
      count[best]++;
    }
  }
  // Is een trui voor een klein deel "jas", dan is dat gewoon dezelfde trui. Bij een broek met een vlek "jurk" net zo.
  const absorb = (group: Piece[], share: number) => {
    const list = group.map((p) => PARTS.indexOf(p)).sort((a, b) => count[b] - count[a]), whole = list.reduce((t, k) => t + count[k], 0);
    for (const k of list.slice(1)) {
      if (!count[k] || count[k] >= whole * share) continue;
      for (let i = 0; i < size; i++) if (kind[i] === k) kind[i] = list[0];
      count[list[0]] += count[k];
      count[k] = 0;
    }
  };
  absorb(UPPER, 0.25);
  absorb(["jurk", "onder"], 0.3);
  // Zit een tas vast aan een schoen, dan is het bijna altijd hetzelfde ding.
  const bag = PARTS.indexOf("tas"), shoe = PARTS.indexOf("schoen");
  let doubt = 0;
  for (const blob of blobs((i) => kind[i] === bag || kind[i] === shoe, n)) {
    const bags = blob.filter((i) => kind[i] === bag).length, main = bags * 2 > blob.length ? bag : shoe;
    if (Math.min(bags, blob.length - bags) < Math.max(4, blob.length * 0.04)) continue;
    for (const i of blob) kind[i] = main;
    doubt ||= main;
  }

  const middle = { x: (f.x0 + f.x1) / 2, y: (f.y0 + f.y1) / 2 }, far = Math.hypot(f.x1 - f.x0, f.y1 - f.y0) / 2;
  return PARTS.slice(1).flatMap((name, at) => {
    const piece = name as Piece, list = blobs((i) => kind[i] === at + 1, n).map((blob) => {
      let edge = 0, sx = 0, sy = 0, sum = 0;
      for (const p of blob) {
        const x = p % n, y = (p - x) / n;
        sx += x; sy += y; sum += sure[p];
        if (x === f.x0 || x === f.x1) edge++;
        if (y === f.y0 || y === f.y1) edge++;
      }
      const cut = Math.min(1, edge / (0.6 * Math.sqrt(blob.length))), off = Math.hypot(sx / blob.length - middle.x, sy / blob.length - middle.y) / far;
      return { blob, cut, sure: sum / blob.length, weight: Math.sqrt(blob.length / all) * (1 - 0.75 * cut) * (1 - 0.55 * off) * LIKELY[piece] };
    });
    const main = list.reduce<(typeof list)[number] | undefined>((a, b) => (!a || b.weight > a.weight ? b : a), undefined);
    if (!main) return [];
    // De tweede schoen hoort erbij, een halve schoen van iemand anders niet. Losse flarden van hetzelfde stuk ook.
    const pair = piece === "schoen" || piece === "sok";
    const mine = list.filter((b) => b === main || (pair ? b.blob.length > main.blob.length * 0.4 && b.cut <= main.cut + 0.3 : b.blob.length > main.blob.length * 0.06));
    const on = new Uint8Array(size), area = mine.reduce((t, b) => t + b.blob.length, 0) / all;
    for (const b of mine) for (const p of b.blob) on[p] = 1;
    // Het uitknipnetwerk weet niet wat het is, maar vaak wel waar het om gaat: een broek op een winkelfoto, niet de trui erboven.
    const inside = main.blob.filter((i) => covers(outline, i, n)).length / main.blob.length;
    return area < 0.004 ? [] : [{ piece, area, weight: main.weight * (0.35 + 0.65 * inside), clear: main.sure >= 0.6, on, ...(doubt === at + 1 && { doubt: doubt === bag ? "schoen" as const : "tas" as const }) }];
  }).sort((a, b) => Number(b.clear) - Number(a.clear) || b.weight - a.weight);
}

/** Waar je uit kunt kiezen: wat er duidelijk op staat. Een jurk lijkt soms een trui met een rok, dus die mag je dan ook kiezen. */
export function choices(found: Found[]): Piece[] {
  const list = found.filter((f, i) => !i || (f.clear && f.weight > found[0].weight * 0.22 && f.area > 0.012)).map((f) => f.piece);
  if (list.includes("onder") && list.includes("boven")) list.push("jurk");
  return PARTS.slice(1).filter((p) => list.includes(p as Piece)) as Piece[];
}

/** Zoek je een trui, dan mag het netwerk hem ook een jas noemen. */
export const fits = (a: Piece | undefined, want: Piece): boolean => a === want || (a !== undefined && UPPER.includes(a) && UPPER.includes(want));
export function pick(found: Found[], want?: Piece): Found | undefined {
  if (!want) return undefined;
  const same = found.find((f) => f.piece === want || f.doubt === want);
  if (same) return { ...same, piece: want, doubt: undefined };
  const near = found.find((f) => fits(f.piece, want)), under = found.find((f) => f.piece === "onder");
  if (want !== "jurk" || !under) return near;
  // Je zegt dat het een jurk is: dan horen boven en onder bij elkaar.
  return { ...under, piece: want, on: under.on.map((v, i) => v || near?.on[i] || 0), area: under.area + (near?.area ?? 0) };
}

/** Deze twee kunnen best hetzelfde stuk zijn: een lang vest heet half jas, een rok half jurk. */
export const alike = (a: Piece, b: Piece): boolean =>
  fits(a, b) || a === "overig" || b === "overig" || (a === "jurk" && b === "onder") || (a === "onder" && b === "jurk");

/** Zit er in de omtrek van het losse stuk niets anders dan dit stuk? Dan was er niets mis. */
export function agrees(mask: Mask, chosen: Found, found: Found[]): boolean {
  const n = Math.sqrt(chosen.on.length), others = found.filter((f) => !alike(f.piece, chosen.piece));
  let mine = 0, other = 0, all = 0;
  for (let i = 0; i < chosen.on.length; i++) {
    if (!covers(mask, i, n)) continue;
    all++;
    if (chosen.on[i]) mine++;
    else if (others.some((f) => f.on[i])) other++;
  }
  return mine > 0 && other < all * 0.2;
}

/** Het stuk met wat ruimte eromheen, in punten van de foto. */
export function around(photo: { width: number; height: number }, on: Uint8Array, n: number): Box {
  const { scale, left, top } = frame(photo, n);
  let x0 = n, y0 = n, x1 = 0, y1 = 0;
  for (let i = 0; i < on.length; i++) {
    if (!on[i]) continue;
    const x = i % n, y = (i - x) / n;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  const room = Math.max(x1 - x0, y1 - y0) * 0.16 + 3, at = (v: number, off: number, max: number) => Math.max(0, Math.min(max, Math.round((v - off) * scale)));
  const l = at(x0 - room, left, photo.width), r = at(x1 + room, left, photo.width), t = at(y0 - room, top, photo.height), b = at(y1 + room, top, photo.height);
  return { x: l, y: t, w: r - l, h: b - t };
}

export function crop(photo: Pixels, box: Box): Pixels {
  if (!box.x && !box.y && box.w === photo.width && box.h === photo.height) return photo;
  const data = new Uint8Array(box.w * box.h * 3);
  for (let y = 0; y < box.h; y++) {
    const from = ((box.y + y) * photo.width + box.x) * 3;
    data.set(photo.data.subarray(from, from + box.w * 3), y * box.w * 3);
  }
  return { width: box.w, height: box.h, data };
}

/** Hoeveel zekerder deze soorten samen zijn dan alle andere samen: boven nul hoort het punt erbij. */
function margin(kinds: Float32Array, size: number, mine: number[], i: number): number {
  const sum = (ks: number[]) => {
    const top = Math.max(...ks.map((k) => kinds[k * size + i]));
    return top + Math.log(ks.reduce((t, k) => t + Math.exp(kinds[k * size + i] - top), 0));
  };
  return Math.max(-8, Math.min(8, sum(mine) - sum(ALL.filter((k) => !mine.includes(k)))));
}
const ALL = PARTS.map((_, k) => k);

/** Welke soorten bij de stof van dit stuk horen. Is er geen losse jas gevonden, dan is een vlek "jas" op een trui gewoon trui. */
function family(chosen: Found, found: Found[]): number[] {
  const whole: Piece[] = ["jurk", "boven", "jas", "onder"], split = chosen.piece === "jurk" && !found.some((f) => f.piece === "jurk");
  const near = PARTS.slice(1).filter((p) => p !== "overig" && p !== chosen.piece && alike(chosen.piece, p as Piece) && !found.some((f) => f.piece === p && f.clear));
  return [chosen.piece, ...(split ? whole.slice(1) : near), ...(chosen.piece === "schoen" ? ["tas"] : [])].map((p) => PARTS.indexOf(p as Piece)).filter((k, i, l) => l.indexOf(k) === i);
}

/** Een schoen of toch een tas? Van dichtbij (near, op de uitsnede box) is dat goed te zien. */
export function settle(photo: { width: number; height: number }, chosen: Found, n: number, box: Box, near: Mask): Found {
  if (!chosen.doubt) return chosen;
  const a = frame(photo, n), b = frame({ width: box.w, height: box.h }, near.n), size = near.n * near.n, one = PARTS.indexOf(chosen.piece) * size, two = PARTS.indexOf(chosen.doubt) * size;
  let vote = 0;
  for (let i = 0; i < chosen.on.length; i++) {
    if (!chosen.on[i]) continue;
    const x = Math.floor((((i % n) + 0.5 - a.left) * a.scale - box.x) / b.scale + b.left), y = Math.floor(((Math.floor(i / n) + 0.5 - a.top) * a.scale - box.y) / b.scale + b.top);
    if (x >= 0 && y >= 0 && x < near.n && y < near.n) vote += Math.sign(near.data[two + y * near.n + x] - near.data[one + y * near.n + x]);
  }
  return { ...chosen, piece: vote > 0 ? chosen.doubt : chosen.piece, doubt: undefined };
}

/**
 * De omtrek van het gekozen stuk op de uitsnede. Welke stof waar begint weet near (en far, van de hele foto, als
 * geheugensteun); waar de rand precies loopt weet edge, het uitknipnetwerk.
 */
export function pieceMask(photo: Pixels, far: Mask, chosen: Found, found: Found[], box: Box, near: Mask, edge: Mask): Mask {
  const n = edge.n, size = n * n, mine = family(chosen, found), a = frame(photo, far.n), b = frame({ width: box.w, height: box.h }, n), data = new Float32Array(size).fill(-8), was = new Uint8Array(size);
  const sure = (m: Mask) => Float32Array.from({ length: m.n * m.n }, (_, i) => margin(m.data, m.n * m.n, mine, i)), here = sure(near), there = sure(far);
  /** De waarde tussen vier punten in. */
  const at = (v: Float32Array, m: number, x: number, y: number) => {
    const ix = Math.max(0, Math.min(m - 2, Math.floor(x))), iy = Math.max(0, Math.min(m - 2, Math.floor(y))), u = Math.max(0, Math.min(1, x - ix)), w = Math.max(0, Math.min(1, y - iy)), o = iy * m + ix;
    return (v[o] * (1 - u) + v[o + 1] * u) * (1 - w) + (v[o + m] * (1 - u) + v[o + m + 1] * u) * w;
  };
  for (let y = b.y0; y <= b.y1; y++) {
    for (let x = b.x0; x <= b.x1; x++) {
      const i = y * n + x, fx = (box.x + (x + 0.5 - b.left) * b.scale) / a.scale + a.left - 0.5, fy = (box.y + (y + 0.5 - b.top) * b.scale) / a.scale + a.top - 0.5, s = near.n / n;
      data[i] = 0.65 * at(here, near.n, (x + 0.5) * s - 0.5, (y + 0.5) * s - 0.5) + 0.35 * at(there, far.n, fx, fy) + Math.max(-EDGE, Math.min(EDGE, edge.data[i] * 0.5));
      was[i] = chosen.on[Math.round(fy) * far.n + Math.round(fx)] ?? 0;
    }
  }
  // Alleen de vlakken die we op de hele foto ook al bij dit stuk vonden.
  const list = blobs((i) => data[i] > 0, n);
  for (const blob of list) if (blob.filter((p) => was[p]).length < blob.length * 0.3) for (const p of blob) data[p] = -4;
  return { data, n };
}
/** Zoveel mag de rand van het uitknipnetwerk verschuiven aan wat het soort zegt. */
const EDGE = 1.2;

/** De uitsnede met alles wat er niet bij hoort effen gemaakt, zodat het herkennen alleen dit stuk ziet. */
export function alone(photo: Pixels, mask: Mask): Pixels {
  const { scale, left, top } = frame(photo, mask.n), data = photo.data.slice();
  for (let y = 0; y < photo.height; y++) {
    const row = Math.min(mask.n - 1, Math.floor((y + 0.5) / scale + top)) * mask.n;
    for (let x = 0; x < photo.width; x++) if (mask.data[row + Math.min(mask.n - 1, Math.floor((x + 0.5) / scale + left))] < -0.5) data.fill(209, (y * photo.width + x) * 3, (y * photo.width + x) * 3 + 3);
  }
  return { ...photo, data };
}
