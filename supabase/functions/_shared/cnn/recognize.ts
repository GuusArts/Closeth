// Vertaalt de scores van het netwerk naar de kenmerken van een kledingstuk.
//
// Het netwerk ziet: type, kleuren, patroon en (als het zeker genoeg is) materiaal.
// Seizoen, formaliteit en warmte zijn niet op een foto te zien; die volgen uit
// het type en het materiaal, en zijn dus een startpunt dat je zelf bijstelt.
import type { CATEGORIES, Classification } from "../taxonomy.ts";
import { care, type Fabric } from "../fabric.ts";
import { decode, type Pixels, toInput } from "./image.ts";
import type { Press } from "./iron.ts";
import { kindsOf } from "./kinds.ts";
import { run, spec } from "./namer.ts";
import type { Mask, Scores } from "./net.ts";
import { agrees, alike, alone, around, type Box, choices, crop, type Found, findPieces, type Piece, pick, pieceMask, settle } from "./parts.ts";
import { outline } from "./scissors.ts";
import type { Hint } from "../title.ts";
import { type Turn, turnMask, turnPhoto } from "./turn.ts";
import { uprightChance } from "./upright.ts";

type Category = (typeof CATEGORIES)[number];
interface TypeInfo {
  label: string; category: Category; het?: boolean; formality: Classification["formality"];
  warmth: number; seasons: Classification["seasons"]; material?: string;
}
const ALL: Classification["seasons"] = ["spring", "summer", "autumn", "winter"];
const COLD: Classification["seasons"] = ["autumn", "winter"];
const WARM: Classification["seasons"] = ["spring", "summer"];
const MILD: Classification["seasons"] = ["spring", "autumn", "winter"];

const INFO: Record<string, TypeInfo> = {
  tshirt: { label: "T-shirt", het: true, category: "top", formality: "casual", warmth: 2, seasons: ["spring", "summer", "autumn"] },
  overhemd: { label: "overhemd", het: true, category: "top", formality: "smart_casual", warmth: 2, seasons: ALL },
  blouse: { label: "blouse", category: "top", formality: "smart_casual", warmth: 2, seasons: ["spring", "summer", "autumn"] },
  top: { label: "top", category: "top", formality: "casual", warmth: 1, seasons: WARM },
  trui: { label: "trui", category: "top", formality: "casual", warmth: 4, seasons: MILD },
  vest: { label: "vest", het: true, category: "top", formality: "casual", warmth: 3, seasons: MILD },
  hoodie: { label: "hoodie", category: "top", formality: "casual", warmth: 4, seasons: MILD },
  blazer: { label: "blazer", category: "outerwear", formality: "business", warmth: 3, seasons: MILD },
  jas: { label: "jas", category: "outerwear", formality: "casual", warmth: 4, seasons: ["spring", "autumn"] },
  winterjas: { label: "winterjas", category: "outerwear", formality: "casual", warmth: 5, seasons: COLD },
  bodywarmer: { label: "bodywarmer", category: "outerwear", formality: "casual", warmth: 3, seasons: MILD },
  broek: { label: "broek", category: "bottom", formality: "smart_casual", warmth: 3, seasons: ALL },
  jeans: { label: "jeans", category: "bottom", formality: "casual", warmth: 3, seasons: MILD, material: "denim" },
  legging: { label: "sportbroek", category: "bottom", formality: "sport", warmth: 3, seasons: ALL },
  korte_broek: { label: "korte broek", category: "bottom", formality: "casual", warmth: 1, seasons: WARM },
  rok: { label: "rok", category: "bottom", formality: "smart_casual", warmth: 2, seasons: ["spring", "summer", "autumn"] },
  jurk: { label: "jurk", category: "dress", formality: "smart_casual", warmth: 2, seasons: ["spring", "summer", "autumn"] },
  sneakers: { label: "sneakers", category: "shoes", formality: "casual", warmth: 3, seasons: ALL },
  nette_schoenen: { label: "nette schoenen", category: "shoes", formality: "business", warmth: 3, seasons: ALL },
  hakken: { label: "hakken", category: "shoes", formality: "formal", warmth: 2, seasons: ["spring", "summer", "autumn"] },
  sandalen: { label: "sandalen", category: "shoes", formality: "casual", warmth: 1, seasons: WARM },
  pet: { label: "pet", category: "accessory", formality: "casual", warmth: 2, seasons: ALL },
  tas: { label: "tas", category: "accessory", formality: "casual", warmth: 1, seasons: ALL },
  riem: { label: "riem", category: "accessory", formality: "smart_casual", warmth: 1, seasons: ALL },
  horloge: { label: "horloge", het: true, category: "accessory", formality: "smart_casual", warmth: 1, seasons: ALL },
  zonnebril: { label: "zonnebril", category: "accessory", formality: "casual", warmth: 1, seasons: WARM },
  sjaal: { label: "sjaal", category: "accessory", formality: "casual", warmth: 4, seasons: COLD },
  laarzen: { label: "laarzen", category: "shoes", formality: "casual", warmth: 4, seasons: ["autumn", "winter"] },
  sieraad: { label: "sieraad", het: true, category: "accessory", formality: "smart_casual", warmth: 1, seasons: ALL },
};

/** Welke soorten bij een stuk van de foto horen. */
const TYPES_OF = (piece: Piece): string[] => {
  const of: Partial<Record<Piece, Category>> = { boven: "top", jas: "outerwear", jurk: "dress", onder: "bottom", schoen: "shoes" };
  if (piece === "tas") return ["tas"];
  if (piece === "hoofd") return ["pet"];
  return Object.keys(INFO).filter((t) => INFO[t].category === (of[piece] ?? "accessory") && (of[piece] || !["tas", "pet"].includes(t)));
};
/** Welk stuk van de foto we zoeken als we al weten wat het is. */
export function pieceFor(category: string | null | undefined, type?: string): Piece | undefined {
  if (type === "tas") return "tas";
  if (type === "pet") return "hoofd";
  return ({ top: "boven", outerwear: "jas", dress: "jurk", bottom: "onder", shoes: "schoen" } as Record<string, Piece>)[category ?? (type && INFO[type]?.category) ?? ""];
}
/** Sokken kent het herkennen niet, het uitknippen wel. */
const SOCKS: TypeInfo = { label: "sokken", category: "accessory", formality: "casual", warmth: 2, seasons: ALL };

/** Naam als alleen de hoofdcategorie zeker is. */
const GENERIC: Record<Category, string> = {
  top: "bovenstuk", bottom: "broek of rok", dress: "jurk", outerwear: "jas", shoes: "schoenen", accessory: "accessoire",
};
const ADJECTIVE: Record<string, string> = {
  zwart: "zwarte", blauw: "blauwe", wit: "witte", grijs: "grijze", groen: "groene", rood: "rode", bruin: "bruine",
  paars: "paarse", geel: "gele",
};

// Grenzen gekozen op de validatiefoto's (zie ml/README.md).
export const LIMITS = { notClothing: 0.85, category: 0.6, type: 0.5, color: 0.4, secondColor: 0.7, pattern: 0.5, otherPattern: 0.6, material: 0.65, shopPattern: 0.75 };

export type Recognition = Classification & {
  confidence: number;
  /** Velden waar het netwerk niet zeker van is; de app vraagt je die na te kijken. */
  uncertain: ("category" | "subcategory" | "primary_color" | "pattern" | "materials")[];
};

function softmax(x: number[]): number[] {
  const m = Math.max(...x), e = x.map((v) => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}
const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));
const best = (p: number[]) => p.reduce((b, v, i) => (v > p[b] ? i : b), 0);

/** Boven deze kleurkracht (Lab-chroma) is een stof niet zwart, grijs of wit; gekozen op de validatiefoto's. */
const COLORFUL = 14;
const NEUTRAL = ["zwart", "grijs", "wit"];

/** De kleur van het kledingstuk zelf, rood en geel in Lab. Mediaan over de beeldpunten binnen het masker. */
function tone(photo: Pixels, mask: Mask): [number, number] {
  const n = mask.n, scale = Math.max(photo.width, photo.height) / n;
  const left = (n - photo.width / scale) / 2, top = (n - photo.height / scale) / 2;
  const as: number[] = [], bs: number[] = [];
  const lin = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const f = (t: number) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (mask.data[y * n + x] < 1.5) continue;
      const px = Math.floor((x + 0.5 - left) * scale), py = Math.floor((y + 0.5 - top) * scale);
      if (px < 0 || py < 0 || px >= photo.width || py >= photo.height) continue;
      const i = (py * photo.width + px) * 3, r = lin(photo.data[i]), g = lin(photo.data[i + 1]), b = lin(photo.data[i + 2]);
      const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
      as.push(500 * (X - Y));
      bs.push(200 * (Y - Z));
    }
  }
  if (as.length < 50) return [0, 0];
  const mid = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  return [mid(as), mid(bs)];
}
/** Hoe kleurrijk is het? */
const chroma = (photo: Pixels, mask: Mask): number => Math.hypot(...tone(photo, mask));

/** hint: wat al vaststaat, bijvoorbeeld omdat een winkel het erbij schrijft. */
export function interpret(s: Scores & { chroma?: number; piece?: Piece }, hint: Hint = {}): Recognition {
  const socks = !hint.type && (s.piece ?? hint.piece) === "sok";
  const told = hint.type ? spec.types.indexOf(hint.type) : -1;
  const p = told < 0 ? softmax(s.types) : spec.types.map((_, i) => (i === told ? 1 : 0));
  const none = p[spec.types.indexOf("geen_kleding")];
  const byCategory = new Map<Category, number>();
  spec.types.forEach((t, i) => {
    const c = INFO[t]?.category;
    if (c) byCategory.set(c, (byCategory.get(c) ?? 0) + p[i]);
  });
  // Eerst de categorie, dan het beste type daarbinnen: dat gaat minder vaak ver mis.
  const [category, categoryP] = [...byCategory].sort((a, b) => b[1] - a[1])[0];
  const type = spec.types
    .map((t, i) => ({ t, p: p[i] }))
    .filter((x) => INFO[x.t]?.category === category)
    .sort((a, b) => b.p - a.p)[0];
  const info = socks ? SOCKS : INFO[type.t];
  const sureType = socks || type.p >= LIMITS.type;
  const chance = (...types: string[]) => types.reduce((n, t) => n + (p[spec.types.indexOf(t)] ?? 0), 0);
  const label = sureType
    ? info.label
    : category === "bottom"
    ? (chance("rok") > categoryP / 2 ? "rok" : "broek")
    : GENERIC[category];

  const colorP = s.colors.map(sigmoid);
  const order = colorP.map((v, i) => i).sort((a, b) => colorP[b] - colorP[a]);
  if ((s.chroma ?? 0) > COLORFUL && NEUTRAL.includes(spec.colors[order[0]])) {
    // Donkerrood en marineblauw lijken op zwart, maar de stof zelf is duidelijk gekleurd.
    const k = order.findIndex((i) => !NEUTRAL.includes(spec.colors[i]));
    order.unshift(...order.splice(k, 1));
  }
  const named = hint.color ? spec.colors.indexOf(hint.color) : -1;
  if (named >= 0) {
    order.splice(order.indexOf(named), 1);
    order.unshift(named);
    colorP[named] = 1;
  }
  const color = spec.colors[order[0]];
  const colors = [color, ...order.slice(1, 3).filter((i) => colorP[i] >= LIMITS.secondColor).map((i) => spec.colors[i])];

  // "Overig patroon" is een restklasse; bij een kreukel of schaduw slaat hij te snel aan.
  const patternP = softmax(s.patterns), other = spec.patterns.indexOf("other");
  let pi = patternP[other] >= LIMITS.otherPattern ? other : best(patternP.map((v, i) => (i === other ? 0 : v)));
  if (hint.shop) {
    // Een winkel zet een patroon vrijwel altijd in de naam. Staat het er niet, dan moet het netwerk er zeker van zijn:
    // op gladde winkelfoto's zag het anders bij 20 van 48 effen stukken iets wat er niet was (nu 2, zie ml/README.md).
    const said = hint.pattern ? spec.patterns.indexOf(hint.pattern) : -1;
    pi = said >= 0 ? said : pi !== other && patternP[pi] >= LIMITS.shopPattern ? pi : spec.patterns.indexOf("solid");
  }
  const materialP = softmax(s.materials), mi = best(materialP);
  const material = hint.material
    ? hint.material
    : info.material && sureType
    ? info.material
    : category !== "shoes" && category !== "accessory" && materialP[mi] >= LIMITS.material && spec.materials[mi] !== "denim"
    ? spec.materials[mi]
    : undefined;

  const uncertain: Recognition["uncertain"] = [];
  if (categoryP < LIMITS.category) uncertain.push("category");
  if (!sureType) uncertain.push("subcategory");
  if (colorP[order[0]] < LIMITS.color) uncertain.push("primary_color");
  if (patternP[pi] < LIMITS.pattern && !hint.shop) uncertain.push("pattern");
  if (!material) uncertain.push("materials");

  const het = sureType ? info.het : category === "top" || category === "accessory";
  const adjective = het ? color : ADJECTIVE[color] ?? color;
  const name = `${adjective} ${label}`;
  return {
    name: name[0].toUpperCase() + name.slice(1),
    category,
    subcategory: label.toLowerCase(),
    primary_color: color,
    colors,
    pattern: spec.patterns[pi] as Classification["pattern"],
    materials: material ? [material] : [],
    seasons: info.seasons,
    formality: info.formality,
    warmth: Math.min(5, info.warmth + (material === "wol" ? 1 : 0)),
    style_tags: [],
    brand: null,
    is_clothing: none < LIMITS.notClothing,
    confidence: Math.round(type.p * 100) / 100,
    uncertain,
  };
}

/** Hoe zeker het netwerk op de foto elk materiaal zag; voor de stof (fabric.ts). */
export function materialsOf(s: Scores): Record<string, number> {
  const p = softmax(s.materials);
  return Object.fromEntries(spec.materials.map((m, i) => [m, p[i]]));
}

const PALE = ["wit", "beige", "grijs"];
/** Zo strijken we dit stuk: naar de stof, voorzichtig bij een opdruk, en wit wordt echt wit. */
export function pressFor(s: Scores, fabric: Fabric | null, color?: string | null, shop = false): Press {
  const patterns = softmax(s.patterns), p = (n: string) => patterns[spec.patterns.indexOf(n)] ?? 0, c = (n: string) => sigmoid(s.colors[spec.colors.indexOf(n)] ?? -9);
  // Gewoon strijken maakt van een ruit of brede streep een effen vlak; voorzichtig strijken laat hem heel.
  const lines = p("checked") + p("striped"), print = lines >= 0.5 || p("solid") < 0.12;
  // Weten we dat het lichtblauw is, dan is het niet wit, hoe licht de foto ook is. Twijfelt het netwerk tussen wit en mintgroen,
  // dan ook niet. Bij een fijne ruit of streep is wit maar een van de kleuren: oplichten maakt een pepita-broek wit.
  const tint = Math.max(...spec.colors.map((n, i) => (n === "zwart" || PALE.includes(n) ? 0 : sigmoid(s.colors[i]))));
  const other = (color && !PALE.includes(color)) || lines >= 0.5 || tint >= c("wit") - 0.2;
  const white = other || c("wit") < 0.4 ? 0 : Math.max(0, Math.min(1, (c("wit") / (c("wit") + c("grijs") + c("beige") / 2) - 0.38) / 0.08));
  return { ...care(fabric, shop), print, white: Math.round(white * 100) / 100 };
}

export type Look = Scores & {
  /** De foto en de omtrek, rechtop gezet. */
  photo: Pixels; mask: Mask; chroma: number;
  /** Zoveel kwartslagen met de klok mee is de foto daarvoor gedraaid. */
  turn: Turn;
  /** Wat het netwerk zag in de stand van hiervoor, of voor we het stuk los van de rest bekeken. */
  before?: Scores & { chroma: number };
  /** Staat er meer op de foto: welk stuk dit is, en waar je uit kunt kiezen. */
  piece?: Piece; pieces?: Piece[];
  /** Dan zijn photo en mask alleen dit deel van de foto. */
  crop?: Box;
};
export interface Wanted {
  /** Deze stand is met de hand gekozen, en zo stond hij daarvoor. */
  turn?: Turn; from?: Turn;
  /** Die stand hoort nog bij de hele foto, van voor we de stukken uit elkaar hielden. Wat iemand aanheeft staat al rechtop. */
  stale?: boolean;
  /** Dit stuk koos je zelf. */
  piece?: Piece;
  /** Dit stuk zoeken we het liefst, omdat we al weten wat het is. */
  prefer?: Piece;
}

/** Zo zeker moet het zijn voor we een foto draaien; gekozen op telefoonfoto's (zie ml/README.md). */
const SURE = 0.8;
/** Hoe waarschijnlijk is dit kleding die aan een hanger hoort? Schoenen, tassen en mutsen liggen op een foto alle kanten op. */
function hangs(s: Scores): number {
  const p = softmax(s.types);
  return spec.types.reduce((n, t, i) => (["shoes", "accessory", undefined].includes(INFO[t]?.category) ? n : n + p[i]), 0);
}

/** Welke stukken er op de foto staan, en om welk stuk het gaat. */
function survey(photo: Pixels, want: Wanted) {
  const mask = outline(photo), kinds = kindsOf(photo), views = new Map<Uint8Array, View>();
  /** Een stuk van dichtbij; dat rekenen we per stuk maar een keer uit. */
  const view = (f: Found): View => {
    if (!views.has(f.on)) {
      const box = around(photo, f.on, kinds.n), part = crop(photo, box);
      views.set(f.on, { box, part, near: part === photo ? kinds : kindsOf(part) });
    }
    return views.get(f.on)!;
  };
  const all = findPieces(photo, kinds, mask), clear = all.filter((f) => f.clear);
  const first = pick(all, want.piece) ?? pick(clear, want.prefer) ?? clear[0], apart = Boolean(first && (want.piece || !agrees(mask, first, all)));
  const sure = (f: Found) => (f.doubt && apart ? settle(photo, f, kinds.n, view(f).box, view(f).near) : f), chosen = first && sure(first);
  // Een los vest dat half een jas lijkt, is geen keuze.
  const real = chosen ? [chosen, ...all.filter((f) => f.on !== chosen.on && (apart || !alike(f.piece, chosen.piece))).map(sure)] : [];
  return { mask, kinds, view, all, chosen, apart, real, several: chosen ? choices(real) : [] };
}

/** Waar elk stuk op de foto zit, als deel van de breedte en hoogte, om alleen daarmee te zoeken. */
export function piecesOn(jpeg: Uint8Array): { piece?: Piece; others: boolean; pieces: { piece: Piece; box: [number, number, number, number] }[] } {
  const photo = decode(jpeg), { kinds, chosen, apart, real, several } = survey(photo, {});
  return {
    piece: chosen?.piece,
    // Er staat meer op de foto dan dit stuk, ook al is de rest te klein of te vaag om uit te kiezen.
    others: apart || several.length > 1,
    pieces: several.flatMap((piece) => {
      // Een trui met een broek kan een jurk zijn, maar daar zoeken we niet naar.
      const f = real.find((r) => r.piece === piece);
      if (!f) return [];
      const { x, y, w, h } = around(photo, f.on, kinds.n);
      return [{ piece, box: [x / photo.width, y / photo.height, w / photo.width, h / photo.height] as [number, number, number, number] }];
    }),
  };
}

/**
 * Alles wat het netwerk op een JPEG-foto ziet, plus de foto zelf (om uit te knippen). Staan er meer stukken op, dan gaat
 * het over een ervan. Ligt een los stuk op zijn kant of ondersteboven, dan draaien we de foto eerst: een gedraaide trui
 * lijkt voor het netwerk op een jurk. Wat iemand aanheeft staat al rechtop.
 */
export function look(jpeg: Uint8Array, want: Wanted = {}): Look {
  const photo = decode(jpeg), { mask, kinds, view, all, chosen, apart, several } = survey(photo, want);
  const told = several.length > 1 ? { piece: chosen!.piece, pieces: several } : {};
  if (chosen && apart) return { ...one(photo, mask, kinds, chosen, all, view(chosen), want), ...told, piece: chosen.piece };

  if (want.turn !== undefined) {
    const { turn, from = turn } = want, color = chroma(photo, mask), up = turnPhoto(photo, turn);
    const at = (p: Pixels) => ({ ...run(toInput(p, spec.input)), chroma: color });
    return { ...at(up), photo: up, mask: turnMask(mask, turn), turn, ...(from !== turn && { before: at(turnPhoto(photo, from)) }), ...told };
  }
  const seen = { ...run(toInput(photo, spec.input)), chroma: chroma(photo, mask) };
  const flat: Look = { ...seen, photo, mask, turn: 0, ...told };
  const chance = uprightChance(photo, mask), way = (chance ? best(chance) : 0) as Turn;
  if (!way || chance![way] < SURE) return flat;
  // Een jas op zijn kant lijkt soms een tas. Is hij rechtop heel duidelijk een jas, dan klopt het draaien toch.
  const need = hangs(seen) > 0.3 ? 0.5 : 0.8, up = turnPhoto(photo, way), again = run(toInput(up, spec.input));
  // Is het rechtop ineens geen kleding meer, dan was er niets te draaien.
  if (hangs(again) < need) return flat;
  return { ...again, chroma: seen.chroma, photo: up, mask: turnMask(mask, way), turn: way, before: seen, ...told };
}

interface View { box: Box; part: Pixels; near: Mask }

/** Een stuk van een foto waar meer op staat: van dichtbij, en zonder de rest erbij. */
function one(photo: Pixels, whole: Mask, kinds: Mask, chosen: Found, found: Found[], { box, part, near }: View, want: Wanted): Look {
  const { from } = want, turn = want.stale ? 0 : want.turn ?? 0;
  const mask = pieceMask(photo, kinds, chosen, found, box, near, part === photo ? whole : outline(part)), scores = run(toInput(turnPhoto(alone(part, mask), turn), spec.input)), may = TYPES_OF(chosen.piece);
  // Welk soort stuk het is weten we al; het herkennen kiest alleen nog welk type daarbinnen.
  const types = scores.types.map((v, i) => (may.includes(spec.types[i]) ? v : -40));
  // Beige bij lamplicht, met een roze sok erin, noemt het netwerk roze of geel. De stof zelf is dan eerder geel dan rood, en flets.
  const [red, yellow] = tone(part, mask), warm = yellow > 1.6 * Math.abs(red), pale = Math.hypot(red, yellow) < 20;
  const wrong = [...(warm ? ["roze"] : []), ...(warm && pale ? ["geel", "oranje"] : [])], colors = scores.colors.map((v, i) => (wrong.includes(spec.colors[i]) ? -6 : v));
  return {
    ...scores, types, colors, chroma: Math.hypot(red, yellow), photo: turnPhoto(part, turn), mask: turnMask(mask, turn), turn, crop: box,
    ...(from !== undefined && { before: { ...run(toInput(turnPhoto(photo, from), spec.input)), chroma: chroma(photo, whole) } }),
  };
}

/** De groep die bij een woord als "Hoodie" hoort, als het een van onze eigen woorden is. */
export const categoryOf = (word: string | null | undefined): Category | undefined =>
  Object.values(INFO).find((i) => i.label.toLowerCase() === word?.trim().toLowerCase())?.category;
