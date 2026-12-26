// Codes van kledingstukken: het artikelnummer van het merk (SKU of stijlcode) en de streepjescode.
//
// Een naam past op honderd truien, een code op precies een. Daar doen we twee dingen mee: je kunt de code van een label
// intypen, en heeft een winkel alleen foto's waarop iemand het stuk aanheeft, dan herkennen we hetzelfde stuk bij een
// andere winkel die er wel een losse foto van heeft.

/** Winkels schrijven dezelfde code met en zonder streepjes. */
export const bare = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Het laatste cijfer van een streepjescode controleert de rest. */
export function isBarcode(digits: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(digits)) return false;
  const sum = [...digits].reverse().reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0;
}

export interface Code { code: string; bar: boolean; /** Er staat niets anders in het zoekveld. */ alone: boolean }

/** Zit er een code in wat je typt? "DD1391-100" en "asics 1203B481-021" wel, "levi's 501" en "air max 90" niet. */
export function codeIn(query: string): Code | undefined {
  const q = query.trim(), digits = q.replace(/[\s-]/g, "");
  if (isBarcode(digits)) return { code: digits, bar: true, alone: true };
  const count = (s: string) => (s.match(/\d/g) ?? []).length;
  const words = q.split(/\s+/), named = words.some((w) => !/\d/.test(w) && w.length > 3);
  if (!named && words.length <= 3 && /^[a-z0-9\s./_-]+$/i.test(q) && bare(q).length >= 5 && bare(q).length <= 20 && count(q) >= 3) return { code: bare(q), bar: false, alone: true };
  const one = words.find((w) => /^[a-z0-9./_-]+$/i.test(w) && bare(w).length >= 6 && bare(w).length <= 20 && count(w) >= 3);
  return one ? { code: bare(one), bar: false, alone: false } : undefined;
}

export interface Variant { id?: number; sku?: string | null; barcode?: string | number | null; options?: string[]; featured_image?: { src?: string } | null }
export interface Coded { title?: string; description?: string; options?: (string | { name?: string })[]; variants?: Variant[] }

const barOf = (v: Variant) => { const b = String(v.barcode ?? "").replace(/\D/g, ""); return isBarcode(b) ? b.replace(/^0+/, "") : ""; };

/** Alle maten van de kleur die je bekijkt. */
export function sameColor(file: Coded, id?: string | null): Variant[] {
  const all = file.variants ?? [], own = all.find((v) => String(v.id) === id) ?? all[0];
  if (!own) return [];
  const size = (file.options ?? []).findIndex((o) => /size|maat|taille|gr(ö|oe)(ß|ss)e|talla|taglia/i.test(typeof o === "string" ? o : o.name ?? ""));
  const look = (v: Variant) => (v.options ?? []).filter((_, i) => i !== size).join("|");
  return all.filter((v) => look(v) === look(own));
}

/** Wat de artikelnummers van alle maten gemeen hebben: het nummer van het stuk zelf. Leeg als het geen echt nummer lijkt. */
export function stem(variants: Variant[]): string {
  const codes = variants.map((v) => String(v.sku ?? "").trim()).filter(Boolean);
  if (!codes.length) return "";
  let same = codes[0];
  for (const c of codes) while (!c.startsWith(same)) same = same.slice(0, -1);
  // Een halve maat eraan ("-US" van US8 en US9) hoort er niet bij.
  if (codes.length > 1) same = same.replace(/([-_/. ])[a-z]{0,3}$/i, "");
  const c = bare(same);
  return c.length >= 6 && /\d{3}/.test(c) && /[A-Z]/.test(c) ? same : "";
}

const UNIT = /^\d+(MM|CM|ML|GR|GSM|G|KG|D|DEN|DENIER|FILL|OZ|LBS?|XL|K|DAGEN|DAYS)$/;
/** Alle stijlcodes die een winkel ergens noemt: in de titel, bij het artikelnummer of onderaan de beschrijving. */
export function stylesOf(file: Coded, variants: Variant[]): Set<string> {
  const text = `${file.title ?? ""} ${(file.description ?? "").replace(/<[^>]+>/g, " ")} ${stem(variants)}`, out = new Set<string>();
  for (const [m] of text.matchAll(/\b(?=[A-Z0-9-]*\d{2}[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]{5,14}(?:-[A-Z0-9]{2,5})?\b|\b\d{5,6}-\d{3,4}\b/g)) if (bare(m).length >= 6 && !UNIT.test(bare(m))) out.add(bare(m));
  if (stem(variants)) out.add(bare(stem(variants)));
  return out;
}

const LOOSE_WORDS = new Set("mens men womens women heren dames herren damen uomo donna homme femme unisex adult the and with met en in van voor de het a of for new nieuw sale s m l xl xs xxl".split(" "));
/** De woorden die er in een productnaam toe doen; het merk staat er de ene keer wel en de andere keer niet bij. */
function wordsOf(file: Coded & { vendor?: string }): Set<string> {
  const split = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f'’‘`®™]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const brand = new Set(split(file.vendor ?? ""));
  return new Set(split(file.title ?? "").filter((w) => !brand.has(w) && !LOOSE_WORDS.has(w)));
}

/**
 * Hoe zeker is dit andere product hetzelfde stuk?
 * 3: zelfde streepjescode, dus ook dezelfde kleur. 2: zelfde stijlcode. 1: precies dezelfde naam, en geen codes die elkaar tegenspreken.
 */
export function twinsIn(other: Coded & { vendor?: string }, file: Coded & { vendor?: string }, own: Variant[]): { variants: Variant[]; sure: 1 | 2 | 3 } | undefined {
  const all = other.variants ?? [], bars = new Set(own.map(barOf).filter(Boolean)), exact = all.filter((v) => bars.has(barOf(v)));
  if (exact.length) return { variants: exact, sure: 3 };
  const mine = [...stylesOf(file, own)], skus = own.map((v) => bare(String(v.sku ?? ""))).join(" "), theirs = [...stylesOf(other, all)];
  const bySku = all.filter((v) => mine.some((c) => bare(String(v.sku ?? "")).includes(c)));
  if (bySku.length) return { variants: bySku, sure: 2 };
  // De ene winkel schrijft de kleur achter de code en de andere niet, dus de langste begint met de kortste.
  const same = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
  if (theirs.some((c) => (c.length > 6 && skus.includes(c)) || mine.some((m) => same(m, c)))) return { variants: all, sure: 2 };
  if (mine.length && theirs.length) return undefined;
  const a = wordsOf(file), b = wordsOf(other), brands = [...a, ...b].length && [file.vendor, other.vendor].every(Boolean);
  // Het merk van de een moet in elk geval ergens bij de ander staan.
  const text = `${other.vendor} ${other.title}`.toLowerCase(), first = (file.vendor ?? "").toLowerCase().split(/\s+/)[0];
  if (!brands || !first || !text.includes(first)) return undefined;
  for (const w of [...a]) if (text.split(/[^a-z0-9]+/).includes(w)) b.add(w);
  const shared = [...a].filter((w) => b.has(w)).length;
  return shared >= 4 && a.size - shared === 0 && b.size - shared <= 1 ? { variants: all, sure: 1 } : undefined;
}

/** Hoort deze code bij dit product? Geeft de varianten die hem dragen, of een lege lijst als hij alleen in de tekst staat. */
export function carries(file: Coded, code: Code): Variant[] | undefined {
  const all = file.variants ?? [];
  const hit = all.filter((v) => (code.bar ? barOf(v) === code.code.replace(/^0+/, "") : bare(String(v.sku ?? "")).includes(code.code)));
  if (hit.length) return hit;
  return bare(`${file.title ?? ""} ${(file.description ?? "").replace(/<[^>]+>/g, " ")}`).includes(code.code) ? [] : undefined;
}
