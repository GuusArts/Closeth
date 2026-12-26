// Maakt van de losse regels op een label wat je eraan hebt: code, merk, prijs en stof.
//
// Een telefoon leest een label nooit in een keer foutloos: een Q wordt een 0, een regel valt half weg. Daarom kent dit bestand
// de vorm van codes (twee letters, vier cijfers, streepje, drie cijfers is Nike) en stemmen meerdere beelden samen (Gather).

export interface Seen {
  text: string;
  /** 0-1: hoe zeker de lezer is. */
  sure: number;
  /** Midden, breedte en hoogte van de regel in het beeld. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Leesrichting, voor een label dat schuin hangt. */
  ux?: number;
  uy?: number;
}
/** Wat de camera in een beeld zag. */
export interface Look {
  bars: { text: string; kind: string }[];
  /** De plek is in punten, gemeten vanaf de hoek van het zoekvenster. */
  lines: Seen[];
}
export type Fact = "bar" | "style" | "brand" | "price" | "material" | "name";
export interface Label {
  /** De cijfers onder de streepjescode. */
  bar?: string;
  /** Stijlcode zoals die op het label staat. */
  style?: string;
  brand?: string;
  name?: string;
  price?: number;
  currency?: string;
  /** Bijvoorbeeld "80% katoen, 20% polyester". */
  material?: string;
}

const BRANDS = `Nike;Air Jordan;Jordan;adidas;Puma;Reebok;New Balance;Asics;Onitsuka Tiger;Converse;Vans;Fila;Champion;Kappa;Umbro;Under Armour;Salomon;Hoka;On Running;Saucony;Mizuno;Merrell;Timberland;Dr. Martens;Birkenstock;UGG;Clarks;Ecco;Crocs;Skechers;Levi's;Lee;Wrangler;Diesel;G-Star;G-Star RAW;Replay;Pepe Jeans;Jack & Jones;Only;Only & Sons;Vero Moda;Selected Homme;Selected Femme;Scotch & Soda;Tommy Hilfiger;Tommy Jeans;Calvin Klein;Ralph Lauren;Polo Ralph Lauren;Lacoste;Fred Perry;Gant;Hugo Boss;Boss;Hugo;Guess;Michael Kors;Armani Exchange;Emporio Armani;Carhartt;Carhartt WIP;Dickies;The North Face;Patagonia;Columbia;Arc'teryx;Helly Hansen;Napapijri;Fjallraven;Jack Wolfskin;Mammut;Haglofs;Canada Goose;Moncler;Woolrich;Parajumpers;Barbour;Burberry;Stone Island;C.P. Company;Stussy;Supreme;Palace;Obey;Edwin;Nudie Jeans;Weekday;Monki;COS;ARKET;& Other Stories;H&M;Zara;Bershka;Pull&Bear;Stradivarius;Massimo Dutti;Mango;Uniqlo;Primark;C&A;WE Fashion;HEMA;Zeeman;Esprit;s.Oliver;Tom Tailor;Superdry;Hollister;Abercrombie & Fitch;American Eagle;Gap;Banana Republic;Old Navy;J.Crew;Asos;Boohoo;Shein;Urban Outfitters;Free People;Anthropologie;Sandro;Maje;Ganni;Samsoe Samsoe;Filippa K;Acne Studios;A.P.C.;Ami Paris;Maison Kitsune;Kenzo;Gucci;Prada;Miu Miu;Saint Laurent;Balenciaga;Versace;Dolce & Gabbana;Fendi;Loewe;Marni;Jil Sander;Theory;Suitsupply;Profuomo;Cavallaro;State of Art;Denham;Kings of Indigo;Mud Jeans;Daily Paper;Filling Pieces;Patta;Olaf Hussein;Croyez;Malelions;My Brand;Airforce;Purewhite;Cruyff;Bjorn Borg;Sissy-Boy;Claudia Strater;Expresso;Summum;Fabienne Chapot;Pom Amsterdam;Studio Anneloes;Didi;Costes;America Today;Chasin';Petrol Industries;PME Legend;Vanguard;Cast Iron;No Excess;Lyle & Scott;Farah;Ben Sherman;Gymshark;Lululemon;Alo;Decathlon;Quechua;Domyos;Kipsta;Ellesse;Le Coq Sportif;Sergio Tacchini;K-Swiss;Veja;Common Projects;Axel Arigato;Autry;Golden Goose;Eastpak;Herschel;Longchamp;Coach;Kate Spade;Seidensticker;Olymp;Eton;Marc O'Polo;Rains;Tretorn;Hunter;Aigle;Sebago;Sperry;Ray-Ban`.split(";");

/** Vezels in de talen van een wasetiket, met hoe wij ze noemen. */
const FIBERS: [string, string[]][] = [
  ["katoen", ["cotton", "katoen", "coton", "baumwolle", "algodon", "cotone", "bomuld", "bomull", "algodao", "bawelna"]],
  ["polyester", ["polyester", "poliester", "poliestere"]],
  ["wol", ["wool", "wol", "laine", "wolle", "schurwolle", "scheerwol", "lana", "uld", "ull"]],
  ["merinowol", ["merino", "merinowool"]],
  ["kasjmier", ["cashmere", "kasjmier", "cachemire", "kaschmir", "cachemira"]],
  ["linnen", ["linen", "linnen", "leinen", "lino", "flax"]],
  ["viscose", ["viscose", "viskose", "viscosa", "rayon"]],
  ["elastaan", ["elastane", "elastaan", "elasthan", "elasthanne", "elastan", "elastano", "spandex", "lycra"]],
  ["nylon", ["nylon", "polyamide", "polyamid", "poliamida", "poliammidica", "poliammide"]],
  ["acryl", ["acrylic", "acryl", "polyacryl", "acrylique", "acrilico", "polyacrylic"]],
  ["zijde", ["silk", "zijde", "soie", "seide", "seda", "seta"]],
  ["lyocell", ["lyocell", "tencel"]],
  ["modal", ["modal"]],
  ["leer", ["leather", "leer", "leder", "cuir", "cuero", "pelle"]],
  ["suède", ["suede", "suède"]],
  ["dons", ["down", "dons", "daunen", "duvet"]],
  ["alpaca", ["alpaca", "alpaka"]],
  ["mohair", ["mohair"]],
  ["hennep", ["hemp", "hennep", "hanf", "chanvre"]],
  ["polyurethaan", ["polyurethane", "polyurethaan", "polyurethan", "poliuretano"]],
];

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f’'`´]/g, "").toLowerCase();
const tight = (s: string) => plain(s).replace(/[^a-z0-9&]/g, "");

/** Hoeveel tekens er anders zijn; stopt zodra het er te veel worden. */
function off(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length];
}

const KNOWN = BRANDS.map((name) => ({ name, key: tight(name) })).sort((a, b) => b.key.length - a.key.length);
/** Merken die ook gewoon een woord zijn, tellen alleen als ze los op een regel staan. */
const WORDY = new Set(["only", "gap", "boss", "hugo", "lee", "guess", "coach", "supreme", "champion", "theory", "mango", "weekday", "obey", "palace", "hunter", "didi", "alo", "cos", "replay", "vanguard", "airforce", "mybrand", "costes", "columbia", "fila", "gant", "vans", "eton", "olymp", "aigle", "arket", "theory", "summum", "expresso", "hema", "autry", "veja", "patta", "asos", "edwin", "farah", "denham", "rains"]);

function brandIn(text: string): { name: string; good: number } | undefined {
  const words = plain(text).split(/[^a-z0-9&]+/).filter(Boolean), all = words.join("");
  for (const { name, key } of KNOWN) {
    const n = name.split(/[\s-]+/).length;
    if (all === key) return { name, good: 3 };
    if (WORDY.has(key)) continue;
    for (let i = 0; i < words.length; i++) {
      for (let len = 1; len <= Math.min(n + 1, words.length - i); len++) {
        const part = words.slice(i, i + len).join("");
        if (part === key) return { name, good: 2 };
        // Een letter verkeerd gelezen mag, bij een merk dat lang genoeg is om niet iets anders te zijn.
        if (key.length >= 6 && off(part, key, 1) <= 1) return { name, good: 1 };
      }
    }
  }
  return undefined;
}

const TO_DIGIT: Record<string, string> = { O: "0", D: "0", Q: "0", U: "0", I: "1", L: "1", T: "7", Z: "2", S: "5", B: "8", G: "6", A: "4" };
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "2": "Z", "5": "S", "8": "B", "6": "G", "4": "A" };
/** Leest een code nog eens met de vorm ernaast: # is een cijfer, @ een letter, de rest staat er zo. */
function mold(text: string, shape: string): string | undefined {
  if (text.length !== shape.length) return undefined;
  let out = "", wrong = 0;
  for (let i = 0; i < shape.length; i++) {
    const c = text[i], s = shape[i];
    if (s === "#") { if (/\d/.test(c)) out += c; else if (TO_DIGIT[c]) { out += TO_DIGIT[c]; wrong++; } else return undefined; }
    else if (s === "@") { if (/[A-Z]/.test(c)) out += c; else if (TO_LETTER[c]) { out += TO_LETTER[c]; wrong++; } else return undefined; }
    else if (/[-\s/]/.test(s)) { if (!/[-\s/.–_]/.test(c)) return undefined; out += s; }
    else if (c === s || TO_DIGIT[c] === s || TO_LETTER[c] === s) out += s;
    else return undefined;
  }
  return wrong <= 2 ? out : undefined;
}

/** Hoe merken hun codes schrijven. of: aan deze vorm herken je het merk al. */
const SHAPES: { shape: string; brand?: RegExp; of?: string }[] = [
  { shape: "@@####-###", of: "Nike" },
  { shape: "######-###", brand: /nike|jordan|converse/i },
  { shape: "####@###-###", of: "Asics" },
  { shape: "#####-####", brand: /levi/i },
  { shape: "######-##", brand: /puma/i },
  { shape: "@@####", brand: /adidas/i },
  { shape: "@#####", brand: /adidas/i },
  { shape: "@@@###@@@", brand: /balance/i },
  { shape: "@####@@#", brand: /balance/i },
  { shape: "@@###@@#", brand: /balance/i },
  { shape: "I0#####", brand: /carhartt/i },
  ...["MW0MW#####", "WW0WW#####", "DM0DM#####", "DW0DW#####"].map((shape) => ({ shape, of: "Tommy Hilfiger" })),
  ...["J30J######", "J20J######", "K10K######"].map((shape) => ({ shape, of: "Calvin Klein" })),
  ...["NF0A@@@@", "NF0A####", "NF0A#@@@", "NF0A#@#@"].map((shape) => ({ shape, of: "The North Face" })),
  ...["VN0@#@@@", "VN000@@@"].map((shape) => ({ shape, of: "Vans" })),
  { shape: "####/###/###", brand: /zara|bershka|pull|stradi|massimo/i },
];
const SHAPED = SHAPES.filter((s) => !s.brand);
/** Wat er vlak voor een code staat. */
const NAMED_CODE = /\b(?:STYLE|STYLE ?CODE|STYL|ARTICLE|ARTIKEL(?:NR|NUMMER)?|ART|ART ?NO|ART ?NR|REF|REFERENCE|MODEL|MODELL|SKU|P\/N|PRODUCT ?(?:CODE|NO)|ITEM(?: ?NO)?|CODE|NR|NO)\b[\s.:#°]*([A-Z0-9][A-Z0-9./-]{4,17})/;
const NOT_CODE = /^(RN|CA|WPL|FW|SS|AW|SP|PO|LOT|TEL|EN|ISO)[\s#-]?\d|^\d{1,3}[.,/-]\d{1,2}[.,/-]\d{2,4}$|%|WWW|\.(COM|NL|EU)/;

function styleIn(text: string, brand?: string): { code: string; good: number; of?: string } | undefined {
  const up = text.toUpperCase().replace(/[–—]/g, "-").trim();
  for (const { shape, brand: only, of } of brand ? SHAPES : SHAPED) {
    if (only && !only.test(brand ?? "")) continue;
    const sep = /[-/]/.test(shape);
    for (let i = 0; i + shape.length <= up.length; i++) {
      // Een code begint en eindigt bij een spatie of rand.
      if (i && /[A-Z0-9]/.test(up[i - 1])) continue;
      if (/[A-Z0-9]/.test(up[i + shape.length] ?? "")) continue;
      const raw = up.slice(i, i + shape.length), hit = mold(raw, shape);
      if (hit && (raw.match(/\d/g) ?? []).length >= 3) return { code: hit, of, good: raw.replace(/[\s_.]/g, "-") === hit ? (sep ? 3 : 2) : 1.5 };
    }
  }
  const named = up.match(NAMED_CODE)?.[1]?.replace(/[./-]+$/, "");
  if (named && (named.match(/\d/g) ?? []).length >= 3 && !NOT_CODE.test(named)) return { code: named, good: 2 };
  return undefined;
}

const MONEY = /(?:(€|EUR|£|GBP|\$|USD)\s*(\d{1,4})\s?[.,]\s?(\d{2}|-)(?!\d))|(?:(?<![\d.,])(\d{1,4})\s?[.,]\s?(\d{2}|-)\s*(€|EUR|£|GBP)(?![A-Z]))/gi;
const COIN: Record<string, string> = { "€": "EUR", EUR: "EUR", "£": "GBP", GBP: "GBP", $: "USD", USD: "USD" };

function pricesIn(lines: Seen[]): { price: number; currency: string; good: number }[] {
  const out: { price: number; currency: string; good: number }[] = [], heights = lines.map((l) => l.h).sort((a, b) => a - b), usual = heights[heights.length >> 1] ?? 0;
  for (const l of lines) {
    let found = false;
    for (const m of l.text.matchAll(MONEY)) {
      const whole = m[2] ?? m[4], cents = m[3] ?? m[5], price = Number(whole) + (cents === "-" ? 0 : Number(cents) / 100);
      if (price >= 1 && price < 5000) { out.push({ price, currency: COIN[(m[1] ?? m[6]).toUpperCase()], good: 2 }); found = true; }
    }
    // Zonder euroteken: alleen als er verder niets op de regel staat en het groot gedrukt is.
    const bare = found ? undefined : l.text.trim().match(/^[^\w]?(\d{1,3})[.,](\d{2}|-)$/);
    if (bare && l.h >= usual * 1.15) { const price = Number(bare[1]) + (bare[2] === "-" ? 0 : Number(bare[2]) / 100); if (price >= 3) out.push({ price, currency: "EUR", good: 1 }); }
  }
  return out;
}

const fiberOf = (word: string): string | undefined => {
  const w = plain(word).replace(/[^a-z]/g, "");
  if (w.length < 3) return undefined;
  for (const [name, all] of FIBERS) for (const f of all) if (w === f || (f.length >= 5 && (w.startsWith(f) || off(w.slice(0, f.length + 1), f, 1) <= 1 || off(w, f, 1) <= 1))) return name;
  return undefined;
};
const LINING = /lining|voering|futter|doublure|fodera|forro|foder|fill|vulling|trim|garnit|decora/i;

/** De buitenstof: de eerste stoffen die samen honderd procent zijn. */
function materialIn(lines: Seen[]): string | undefined {
  const parts = new Map<string, number>();
  let sum = 0, inside = false;
  for (const l of [...lines].sort((a, b) => a.y - b.y)) {
    const text = l.text.replace(/(\d)\s*(?:9\/6|9\/|°\/[o0]|[o0]\/[o0]|96)(?=\s*[A-Za-z])/g, "$1%").replace(/\b[1I]?[O0]{2}%/gi, "100%").replace(/\b1[O0]{2}\b/gi, "100");
    if (LINING.test(text) && !/%/.test(text)) { inside = true; continue; }
    for (const m of text.matchAll(/(\d{1,3})\s?%\s*([^\d%,;]{3,40})/g)) {
      const pct = Number(m[1]), name = m[2].split(/[\s/\\,.:-]+/).slice(0, 4).map(fiberOf).find(Boolean);
      if (!name || pct < 1 || pct > 100 || parts.has(name) || sum + pct > 100 || inside) continue;
      parts.set(name, pct);
      sum += pct;
    }
    if (sum >= 100) break;
    if (/shell|buiten|outer|oberstoff|tissu|body|corps/i.test(text)) inside = false;
  }
  if (!parts.size) return undefined;
  // "10% katoen" en verder niets: daar viel een nul weg.
  if (parts.size === 1 && sum === 10) return `100% ${[...parts][0][0]}`;
  return [...parts].sort((a, b) => b[1] - a[1]).map(([name, pct]) => `${pct}% ${name}`).join(", ");
}

const KINDS = /\b(dunk|air (?:max|force)|jordan|retro|samba|gazelle|superstar|stan smith|chuck|old skool|low|high|mid|og|hoodie|hooded|sweat(?:er|shirt)?|crew(?:neck)?|jumper|knit|cardigan|t-?shirt|tee|polo|shirt|blouse|top|jeans|denim|pants?|trousers?|chino|cargo|shorts?|skirt|dress|jacket|coat|parka|puffer|vest|gilet|blazer|bomber|fleece|sneakers?|boots?|loafers?|beanie|cap|scarf|belt|bag|trui|vest|jas|broek|rok|jurk|overhemd|shirt|muts|sjaal|riem|tas|laars|laarzen|slim|straight|regular|relaxed|loose|oversized)\b/i;
const DULL = /\bcom\b|made ?in|wash|dry|iron|bleach|care|%|www|\.com|import|size|maat|colou?r|kleur|exclusive|warning|keep away/i;
/** De naam van het stuk: een regel met het merk en meer erin, of een regel waar een soort kleding in staat. */
function nameIn(lines: Seen[], brand?: string): string | undefined {
  const tidy = (t: string) => t.replace(/[^\p{L}\p{N}&'. -]/gu, " ").replace(/\s+/g, " ").trim(), key = brand && tight(brand);
  const ok = lines.flatMap((l) => {
    const text = tidy(l.text), words = text.match(/[\p{L}\p{N}]{2,}/gu) ?? [];
    if (l.sure < 0.85 || words.length < 2 || text.length > 48 || DULL.test(text) || !/^\p{L}/u.test(text)) return [];
    const kind = KINDS.test(text), more = key && tight(text).includes(key) && tight(text).length > key.length + 3;
    return kind || more ? [{ text, worth: (kind ? 2 : 0) + (more ? 1 : 0) + l.h / 1000 }] : [];
  });
  return ok.sort((a, b) => b.worth - a.worth)[0]?.text;
}

/** Wat er op een beeld van een label staat. used: welke regel wat was, om het in beeld aan te strepen. */
export function readLabel(lines: Seen[], bars: string[] = []): Label & { good: Partial<Record<Fact, number>>; used: Map<Seen, Fact> } {
  const used = new Map<Seen, Fact>(), good: Partial<Record<Fact, number>> = {}, out: Label = {};
  let top = 0;
  for (const l of lines) {
    const b = brandIn(l.text), worth = b ? b.good * l.sure * Math.sqrt(l.h) : 0;
    if (b && worth > top) { top = worth; out.brand = b.name; good.brand = b.good; for (const [k, v] of used) if (v === "brand") used.delete(k); used.set(l, "brand"); }
  }
  let style = 0, maker: string | undefined;
  for (const l of lines) {
    const s = styleIn(l.text, out.brand);
    if (s && s.good * l.sure > style) { style = s.good * l.sure; maker = s.of; out.style = s.code; good.style = s.good; for (const [k, v] of used) if (v === "style") used.delete(k); used.set(l, "style"); }
  }
  if (!out.brand && maker) { out.brand = maker; good.brand = 1; }
  // Van een afgeprijsd stuk telt de laagste prijs; staat er een europrijs, dan die.
  const prices = pricesIn(lines), euro = prices.filter((p) => p.currency === "EUR"), sure = (euro.length ? euro : prices).sort((a, b) => b.good - a.good || a.price - b.price)[0];
  if (sure) { out.price = sure.price; out.currency = sure.currency; good.price = sure.good; const l = lines.find((x) => x.text.replace(/\s/g, "").includes(String(Math.floor(sure.price))) && /[.,]/.test(x.text)); if (l) used.set(l, "price"); }
  out.material = materialIn(lines);
  if (out.material) { good.material = 1; for (const l of lines) if (/%/.test(l.text) && !used.has(l)) used.set(l, "material"); }
  out.name = nameIn(lines, out.brand);
  if (out.name) good.name = 1;
  if (bars[0]) { out.bar = bars[0]; good.bar = 3; }
  return { ...out, good, used };
}

/** Telt over meerdere beelden mee wat er het vaakst en zekerst gelezen is. */
export class Gather {
  private votes = new Map<Fact, Map<string, number>>();
  /** Aan welk label we bezig zijn. */
  private which?: string;
  private maker?: string;

  add(one: ReturnType<typeof readLabel>) {
    this.count(one);
    // Een andere streepjescode of stijlcode is een ander stuk: dan telt wat we van het vorige wisten niet meer.
    const now = this.top("bar", 1)[0] ?? this.top("style", 4)[0], other = this.which && now && this.which !== now && /^\d+$/.test(this.which) === /^\d+$/.test(now);
    // Niet elk label heeft een code. Een ander merk is ook een ander label, zolang de code van net er niet meer op staat.
    const maker = this.top("brand", 2)[0], moved = this.maker && maker && this.maker !== maker && !(this.which && (one.bar === this.which || one.style === this.which));
    if (other || moved) {
      this.votes.clear();
      this.count(one);
    }
    this.which = moved ? (one.bar ?? one.style) : (now ?? this.which);
    this.maker = maker ?? this.maker;
  }

  private count(one: ReturnType<typeof readLabel>) {
    const put = (fact: Fact, value: string | undefined) => {
      if (!value) return;
      const all = this.votes.get(fact) ?? new Map<string, number>();
      // Wat er nu staat gaat voor: iets anders van daarnet zakt langzaam weg.
      for (const [v, n] of all) if (v !== value) all.set(v, n * 0.8);
      all.set(value, (all.get(value) ?? 0) + (one.good[fact] ?? 1));
      this.votes.set(fact, all);
    };
    put("bar", one.bar);
    put("style", one.style);
    put("brand", one.brand);
    put("price", one.price === undefined ? undefined : `${one.price} ${one.currency}`);
    put("material", one.material);
    put("name", one.name);
  }

  private top(fact: Fact, enough: number): string[] {
    return [...(this.votes.get(fact) ?? [])].filter(([, n]) => n >= enough).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([v]) => v);
  }

  /** Wat we inmiddels geloven. */
  label(): Label {
    const [price, currency] = this.top("price", 2)[0]?.split(" ") ?? [];
    return {
      bar: this.top("bar", 1)[0],
      style: this.top("style", 3)[0],
      brand: this.top("brand", 2)[0],
      name: this.top("name", 2)[0],
      ...(price && { price: Number(price), currency }),
      material: this.top("material", 2)[0],
    };
  }

  /** De codes om op te zoeken, de zekerste eerst, met erachter wat er ook gestaan kan hebben. enough: zo zeker moet het minstens zijn. */
  codes(enough = 1): string[] {
    const all = this.top("style", enough).slice(0, 2);
    const more = all.flatMap((c) => {
      const m = c.match(/^([A-Z])([A-Z])(\d{4}-\d{3})$/);
      if (!m) return [];
      // Een D, O en Q lijken op elkaar. En SS5088 is 555088: oudere codes hebben helemaal geen letters.
      const round = "DOQ".includes(m[2]) ? [..."DQO"].filter((x) => x !== m[2]).map((x) => m[1] + x + m[3]) : [];
      const bare = [m[1], m[2]].map((x) => ({ S: "5", B: "8", G: "6", Z: "2", I: "1" })[x]);
      return bare[0] && bare[1] ? [bare.join("") + m[3], ...round] : round;
    });
    return [...new Set([...all, ...more])];
  }
}

/** Op een label staat alles in hoofdletters: NIKE DUNK LOW wordt Nike Dunk Low. */
const calm = (t: string) => (/\p{Ll}/u.test(t) ? t : t.replace(/\p{L}[\p{L}']*/gu, (w) => (w.length > 2 ? w[0] + w.slice(1).toLowerCase() : w)));
/** Het merk en wat het is, om op te zoeken als er geen code is en om het stuk zo te noemen. */
export function wordsOf({ name, brand }: Label): string | undefined {
  if (!name) return undefined;
  if (!brand) return calm(name);
  // Het merk staat er vaak al in; dan schrijven we het zoals het merk zelf doet.
  const rest = name.replace(new RegExp(brand.replace(/[^\p{L}\p{N}]+/gu, "[^\\p{L}\\p{N}]*"), "iu"), " ").replace(/\s+/g, " ").trim();
  return `${brand} ${calm(rest)}`.trim();
}

/** Alleen de stoffen, de meeste eerst: "80% katoen, 20% polyester" is katoen en polyester. */
export const fibersOf = (material: string): string[] => material.split(",").map((m) => m.replace(/^\s*\d+%\s*/, "").trim()).filter(Boolean);
