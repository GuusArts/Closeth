// Luistert naar een zin in gewone taal ("morgen een bruiloft, zonder zwart") en maakt er een opdracht van voor de app.
// Draait op de telefoon zelf: meteen klaar, zonder internet, en niemand leest mee. Nederlands en Engels.
import type { Occasion } from "./today";

/** Een stuk zoals je het zegt: kleur, soort of materiaal, of een mix daarvan. */
export interface Want {
  color?: string;
  kind?: string;
  material?: string;
}
export type Act = "outfit" | "search" | "wear" | "save" | "wash" | "clean" | "show";
export interface Order {
  act: Act;
  day?: "vandaag" | "morgen";
  occasion?: Occasion;
  /** Hij heeft het koud (warm) of juist warm (luchtig). */
  feel?: "warm" | "luchtig";
  /** Zelf genoemd, in graden. */
  temperature?: number;
  wet?: boolean;
  want: Want[];
  avoid: Want[];
  /** "Niet die jas": het gaat om wat er nu hangt, niet om alle jassen. */
  that?: boolean;
  /** Dit blijft hangen; alleen de rest wisselt. */
  keep: Want[];
  /** Waar bij winkels of in de kast op gezocht wordt. */
  query?: string;
  /** "Ik wil een zwarte jas": heb je die niet, dan is dit een zoekopdracht. */
  open?: boolean;
  /** Is er iets uit de zin begrepen? */
  clear: boolean;
}

type Piece = { category?: string | null; subcategory?: string | null; name?: string | null; shop_title?: string | null; brand?: string | null; primary_color?: string | null; colors?: string[]; materials?: string[]; fabric?: string | null };

const COLORS: [RegExp, string][] = [
  [/^(zwarte?|black)$/, "zwart"], [/^(wit|witte|white)$/, "wit"], [/^(grijze?|grijs|gr[ae]y|antraciet)$/, "grijs"], [/^((licht|donker)?blauwe?|blue|navy|marineblauwe?)$/, "blauw"],
  [/^((licht|donker)?groene?|green|khaki|kaki|olijfgroene?)$/, "groen"], [/^(rode?|rood|red|bordeaux)$/, "rood"], [/^((licht|donker)?bruine?|brown|camel|cognac)$/, "bruin"], [/^(beige|zandkleurige?|creme|ecru)$/, "beige"],
  [/^(roze|pink)$/, "roze"], [/^(gele?|geel|yellow)$/, "geel"], [/^(oranje|orange)$/, "oranje"], [/^(paarse?|purple|lila)$/, "paars"],
];
/** Hoe je een soort noemt, en welke stukken in de kast daarbij horen. */
const KINDS: [string, RegExp, (i: Piece, words: string) => boolean][] = [
  ["korte broek", /^(shorts?|bermuda)$/, (_, w) => /korte broek|short|bermuda/.test(w)],
  ["jeans", /^(jeans?|spijkerbroek(en)?|denims?)$/, (_, w) => /jeans|spijkerbroek/.test(w)],
  ["chino", /^chinos?$/, (_, w) => /chino/.test(w)],
  ["broek", /^(broek(en)?|pantalons?|pants|trousers|joggingbroek|legging|joggers?)$/, (i, w) => i.category === "bottom" && !/\brok/.test(w)],
  ["rok", /^(rok(ken|je)?|skirts?)$/, (_, w) => /\brok|skirt/.test(w)],
  ["jurk", /^(jurk(en|je)?|dress|dresses)$/, (i) => i.category === "dress"],
  ["blazer", /^(blazers?|colbert(s|je)?)$/, (_, w) => /blazer|colbert/.test(w)],
  ["jas", /^(\w*jas(sen|je)?|\w*coats?|jackets?|jack|outerwear|parka|bomber(jack)?|trenchcoat)$/, (i) => i.category === "outerwear"],
  ["hoodie", /^(hoodies?|capuchontrui)$/, (_, w) => /hoodie|capuchon/.test(w)],
  ["vest", /^(vest(en|je)?|cardigans?)$/, (_, w) => /vest|cardigan/.test(w)],
  ["trui", /^(\w*trui(en|tje)?|sweaters?|sweatshirts?|jumpers?|pullovers?)$/, (_, w) => /trui|sweat|hoodie|pullover/.test(w)],
  ["overhemd", /^(overhemd(en)?|hemd|blouses?|bloes(je)?|button ?down)$/, (_, w) => /overhemd|blouse|hemd/.test(w)],
  ["shirt", /^(t-?shirts?|tshirts?|shirts?|shirtje|tee|polo|top(je|s)?)$/, (i, w) => i.category === "top" && /shirt|polo|\btop/.test(w)],
  ["sneakers", /^(sneakers?|gympen|trainers|kicks|sportschoenen|hardloopschoenen)$/, (_, w) => /sneaker/.test(w)],
  ["laarzen", /^(\w*laarzen|\w*laars(jes)?|boots?)$/, (_, w) => /laars|laarzen|boot/.test(w)],
  ["hakken", /^(hakken|pumps?|heels)$/, (_, w) => /hak|pump/.test(w)],
  ["sandalen", /^(sandalen|sandals|slippers?)$/, (_, w) => /sanda|slipper/.test(w)],
  ["schoenen", /^(schoen(en)?|shoes?|loafers?)$/, (i) => i.category === "shoes"],
  ["muts", /^(muts(en|je)?|pet(ten|je)?|hoed|hat|cap|beanie)$/, (_, w) => /muts|\bpet\b|hoed|\bcap\b|beanie/.test(w)],
  ["riem", /^(riem(en)?|belt)$/, (_, w) => /riem|belt/.test(w)],
  ["tas", /^(\w*tas(sen|je)?|rugzak|bags?|backpack)$/, (_, w) => /tas\b|rugzak|\bbag/.test(w)],
  ["sjaal", /^(sjaals?|scarf)$/, (_, w) => /sjaal|scarf/.test(w)],
];
const MATERIALS: [RegExp, string][] = [
  [/^(leren|leer|leather)$/, "leer"], [/^(wollen|wol|wool)$/, "wol"], [/^(linnen|linen)$/, "linnen"], [/^(suede|suedeen)$/, "suede"], [/^(gebreide|brei|knitted|knit)$/, "brei"], [/^(corduroy|ribfluwelen|rib)$/, "corduroy"], [/^(satijnen|satijn|satin|zijden|zijde|silk)$/, "satijn"],
];

const OCCASIONS: [RegExp, Occasion][] = [
  [/bruiloft|trouw(t|en|erij|dag)\b|huwelijk|wedding|\bgala\b|black tie/, "bruiloft"],
  [/\bsport|\bgym\b|fiets(en|tocht)|\bbike\b|cycling|volleybal|basketbal|\bskat(e|en|ing)\b|skien|\bski\b|klimmen|boulder|climb|roeien|dansles|boksen|squash|golfen|weightlift|\blift(en|ing)\b|krachttraining|crossfit|\bhiit\b|(harde|lange) loop|marathon|zumba|\bswim|hik(e|ing)\b|hardlo(op|pen)|\brennen\b|fitness|\btrain(en|ing)\b|yoga|pilates|tennis|padel|voetbal|hockey|zwemmen|wielren|mountainbike|\brun(ning)?\b|jogging\b|work ?out|bootcamp|hiken|wandeltocht/, "sport"],
  [/feest|\bparty\b|verjaardag|\bjarig\b|birthday|borrel|housewarming|celebrat|\bdrinks\b|for a drink|drankje|iets drinken|gathering|get-together|reception|receptie|\bvieren\b|vrijgezellen|afterparty|\bclub\b|uitgaan|\bstappen\b|festival|concert|oud en nieuw|kerst|christmas|new year|jubileum|dansen|kroeg|\bbar\b/, "feest"],
  [/\bdate\b|date ?night|dateavond|samen eten|out for dinner|mijn (vriendin|vriend|lief)\b|girlfriend|boyfriend|uit eten|etentje|\bdiner|\bdinner|restaurant|romanti|valentijn|eerste afspraak|theater|bioscoop|\bfilm\b/, "date"],
  [/\b(\w+)?werk(en|dag|plek|mode|overleg|afspraak)?\b|work ?day|kantoor|office|\bwork(ing)?\b|meeting|vergader|klant|sollicit|interview|present(atie|ation|eren)|\bstage\b|congres|zakelijk|business|\bbaas\b|collega/, "werk"],
  [/gewone dag|\bthuis(blijven)?\b|\bop de bank\b|\bbank hangen|\bbinnen blijven|blijf (lekker )?binnen|niet(s)? naar buiten|geen zin om|niets te doen|(doe|doen) (ik )?(vandaag )?(helemaal |lekker )?(niets|niks)|even rusten|uitrusten|indoors|ontspannen|rustdag|\brust\b|geen plannen|stay(ing|ed)? (in|home|put)|no plans|homebody|\blazy|cozy inside|relax|\bchill|casual|\bschool\b|college|boodschappen|\bhome\b|\bstad\b|hond uitlaten|luie dag|\blui\b|easy|vrije dag|^(doe |iets )?gewoon\b|\brustig(e)?\b/, "gewoon"],
];
const NOT = /^(zonder|geen|niet|nooit|behalve|without|no|not|except|minus|don't|dont|can't|cannot|dan|nothing|niks|niets|skip|skipping|than)$/;
/** Hier houdt een "niet" op. */
const TURN = /^(maar|met|wel|with|but|en dan|want|omdat|because|liefst|graag|naar|voor|for)$/;
const clean = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’`]/g, "'").replace(/\bnon[- ]/g, "not ").replace(/\s+/g, " ").trim();

const wordsOf = (i: Piece) => clean([i.subcategory, i.name, i.shop_title].filter(Boolean).join(" "));

/** Bedoelt hij dit stuk? */
export function matches(w: Want, i: Piece): boolean {
  const words = wordsOf(i);
  if (w.kind && !KINDS.find(([k]) => k === w.kind)![2](i, words)) return false;
  if (w.color && i.primary_color !== w.color && !(i.colors ?? []).slice(0, 2).includes(w.color)) return false;
  if (w.material && i.fabric !== w.material && !(i.materials ?? []).some((m) => clean(m) === w.material) && !MATERIALS.some(([re, m]) => m === w.material && words.split(" ").some((x) => re.test(x)))) return false;
  return true;
}

/** Zegt het terug: "groen trui" wordt "groene trui". */
const BENT: Record<string, string> = { zwart: "zwarte", wit: "witte", grijs: "grijze", blauw: "blauwe", groen: "groene", rood: "rode", bruin: "bruine", geel: "gele", paars: "paarse" };
export function sayWant(w: Want): string {
  const made = w.material === "leer" ? "leren" : w.material === "wol" ? "wollen" : w.material === "brei" ? "gebreide" : w.material === "satijn" ? "satijnen" : w.material;
  const color = w.color && w.kind && !/shirt|hemd|vest$/.test(w.kind) ? BENT[w.color] ?? w.color : w.color;
  return [color, made, w.kind].filter(Boolean).join(" ");
}

/** Leest kleuren, soorten en materialen uit een rij woorden; een kleur hoort bij het soort dat erna komt. */
function pieces(tokens: string[]): Want[] {
  const out: Want[] = [];
  let open: Want = {};
  const close = () => {
    if (open.color || open.kind || open.material) out.push(open);
    open = {};
  };
  tokens.forEach((t, n) => {
    const color = COLORS.find(([re]) => re.test(t))?.[1], material = MATERIALS.find(([re]) => re.test(t))?.[1];
    const kind = (t === "korte" || t === "short") && /^(broek|pants)/.test(tokens[n + 1] ?? "") ? "korte broek" : KINDS.find(([, re]) => re.test(t))?.[0];
    if (color) {
      if (open.color) close();
      open.color = color;
    } else if (kind) {
      if (out.at(-1)?.kind === "korte broek" && kind === "broek" && !open.color) return;
      open.kind = kind;
      close();
    } else if (material) open.material = material;
    else if (/^(en|of|and|or|,)$/.test(t) && (open.color || open.material)) close();
  });
  close();
  return out;
}

const COMMAND = /\b(kun je|kan je|can you|could you|ik wil|ik zoek|i want|i need|i'm looking for|ik heb|ik ben|op zoek naar|zoek(en)?|vind(en)?|koop|kopen|find( me)?|search( for)?|buy|add|toevoegen|voeg|hang|toe|erbij|op|voor (me|mij)|for me|me|mij|graag|please|alsjeblieft|alstublieft|een|nieuwe?|new|some|a|an|even|ook|nog|wel|gezocht|nodig|in mijn kast|aan mijn kast|to my closet|laat|toon|zien|show|mijn|my|al|alle|all|waar (is|zijn)|where (is|are)|eens|iets|something|de|het|the)\b/g;
const queryOf = (s: string) => s.replace(COMMAND, " ").replace(/[^\p{L}\p{N}'&/. -]/gu, " ").replace(/\s+/g, " ").trim();

const DAYS = ["zondag|sunday", "maandag|monday", "dinsdag|tuesday", "woensdag|wednesday", "donderdag|thursday", "vrijdag|friday", "zaterdag|saturday"];

export function listen(sentence: string, now = new Date()): Order {
  const s = clean(sentence), has = (re: RegExp) => re.test(s);
  const order: Order = { act: "outfit", want: [], avoid: [], keep: [], clear: false };

  // Welke dag? "Vanmorgen" en "goedemorgen" gaan niet over morgen.
  if (has(/\b(morgen(ochtend|middag|avond)?|tomorrow|tmrw)\b/) && !has(/goede ?morgen/)) order.day = "morgen";
  else if (has(/vandaag|today|vanavond|tonight|vanmiddag|vanmorgen|vanochtend|\bstraks\b|this (morning|evening|afternoon)|right now/)) order.day = "vandaag";
  else {
    const named = DAYS.findIndex((d) => new RegExp(`\\b(${d})(avond|middag|ochtend)?\\b`).test(s));
    if (named >= 0 && named === (now.getDay() + 1) % 7) order.day = "morgen";
    else if (named >= 0 && named === now.getDay()) order.day = "vandaag";
  }

  // Klaarleggen doe je voor morgen.
  if (!order.day && has(/klaar ?(leg|zet|hang)|leg .*klaar|lay out/)) order.day = "morgen";

  order.occasion = OCCASIONS.find(([re]) => re.test(s))?.[1];

  const degrees = s.match(/(-|min |minus )?(\d{1,2}) ?(graden|degrees|°|celsius)/);
  if (degrees) order.temperature = Number(degrees[2]) * (degrees[1] ? -1 : 1);
  const hot = /iets (wat )?(fris|koel|klein)|heb het (zo |veel |best |te )?(warm|heet)|(is|wordt|was) (het |vandaag )*(zo |heel |erg |best |lekker |echt |veel te )?(warm|heet)\b|(warm|heet) (is|wordt) het|zoveel warmte|warme dag|frisheid|\bheat\b|licht(e)? kled|light kled|hittegolf|licht(e|s)? (van stof|stof|kleding|kleren)|iets lichts|something (light|airy|fresh)|\bairy\b|\blight(weight)? (clothes|outfit|fabric|to wear)|zomerkle|\bsummery|sunny|zonnig|tropisch|te warm|bloedheet|\bhitte|\bheet\b|warm weer|zweet|niet (zo|te) (warm|dik)|luchtig|koeler|dunner|zomers|\bhot\b|cooler|lighter|too warm|breezy/;
  const chilly = /koud|kou\b|\bfris|vries|\bwarmer|warms\b|lekker warm|warm aan|warm(e|s)? (kleren|outfit|voor)|\bdik(ker|ke)\b|cold|chilly|freezing|warm (clothes|outfit)|something warm|keep me warm|iets warm|warm (zijn|worden|blijven|houden|ingepakt|genoeg)|warme (laag|kleding)|warm layer|\bcozy\b(?! inside)|cosy|heavier|bundle up|snijdend|guur|\bkil\b|winters|te dun|too thin/;
  if (order.temperature === undefined) {
    if (has(hot)) order.feel = "luchtig";
    else if (has(chilly)) order.feel = "warm";
  }
  if (has(/regen|\bnat\b|plenst|stortbui|hoost|miezer|noodweer|pouring|downpour|umbrella|paraplu|waterproof|waterdicht|sneeuw|\bbuien|\bbui\b|\brain|\bsnow|\bwet\b|drizzl|\bstorm/) && !has(/geen regen|no rain|niet regen|regent niet/)) order.wet = true;

  // Wat wel en wat niet: een "zonder" geldt tot het volgende "met", "maar" of leesteken.
  const tokens = s.replace(/([,.;!?])/g, " $1 ").split(" ").filter(Boolean);
  const yes: string[] = [], no: string[] = [], stay: string[] = [];
  let bin = yes;
  tokens.forEach((t, n) => {
    // "Anders dan zwart" en "anything other than black" zijn ook een nee; een los "dan" niet.
    if (NOT.test(t) && !(/^(dan|than)$/.test(t) && !/\b(anders|other)\b/.test(tokens.slice(Math.max(0, n - 3), n).join(" ")))) bin = no;
    else if (/^(dezelfde|hetzelfde|same|houd?|keep)$/.test(t)) bin = stay;
    else if (/^[,.;!?]$/.test(t)) {
      // "Zonder zwart, wit en rood" is een opsomming; "geen jas, wel een muts" niet.
      const next = tokens[n + 1] ?? "", list = bin !== yes && (COLORS.some(([re]) => re.test(next)) || KINDS.some(([, re]) => re.test(next)));
      if (!list) bin = yes;
    } else if (TURN.test(t) && !(bin === no && /^(met|with)$/.test(t) && NOT.test(tokens[n - 1] ?? ""))) bin = yes;
    bin.push(t);
  });
  // "Die trui niet": het woordje komt erachter.
  const late = /\b(niet|not)( (aan|meer|nodig|needed|necessary|vandaag|alsjeblieft|please))*$/.test(s.replace(/[.!?]+$/, "").trim()) && pieces(no).length === 0;
  order.avoid = late ? pieces(yes) : pieces(no);
  order.want = late ? [] : pieces(yes);
  order.keep = pieces(stay);
  order.that = order.avoid.length > 0 && tokens.some((t, n) => /^(die|dat|deze|dit|this|that|those|these)$/.test(t) && pieces(tokens.slice(n + 1, n + 3)).length > 0);
  if (has(/laat (die |de |het |mijn )?.+ hangen/)) {
    order.keep.push(...order.want);
    order.want = [];
  }

  // En wat moet er gebeuren?
  const look = /\b(outfits?|combinaties?|setje|voorstel|looks?|idee|ideas?|iets anders|wat kan ik|what (can|could|should) i)\b/;
  const named = order.want.length > 0, mine = has(/\b(mijn|m'n|my)\b/) || tokens.some((t, n) => /^(die|dat|deze|dit|this|that|those|these)$/.test(t) && pieces(tokens.slice(n + 1, n + 3)).length > 0);
  const washed = /(weer|again|eindelijk|finally|net|just|helemaal) (helemaal |weer |totally |all )?(schoon|fris|klaar|clean(ed)?|fresh|gewassen|washed|gestreken|droog|dry)|\bschoon\b|(is|zijn|heb) .*\bgewassen\b|(uit|van) de was\b|\b(is|are|just) (now |all )?clean(ed)?\b|\b(just|i've|have) washed|done with (the )?laundry|out of the (wash|laundry)|(was|wash|laundry) is (klaar|droog|done)|terug in de kast|in de kast (gezet|gehangen)|niet meer (vies|in de was)|kan weer aan|\b(is|are) ready\b/;
  const soiled = /(in|bij|naar) de (was|stomerij)(mand|machine)?\b|wasmand|wasbeurt|was nodig|\bfilthy\b|\bvies(e)?\b|\bvuil(e)?\b|vlek|laundry|\bdirty\b|\bgross\b|\bstain|in the wash|(getting|be|being) washed|needs? (a wash|washing|to be washed|cleaning)|\bwash (my|the|this|that|these|those)\b|(moet|moeten|even|mag|kan) .*(wassen|gewassen)\b|\bstink|niet (meer )?(echt |helemaal )?(schoon|fris)|not clean|ruikt|smell/;
  const wearing = /\b(dit|deze|hem|die|dat|zo)\b.*\b(doe|trek|draag|neem|ga)\b.*\b(ik|aan|dragen)\b|\b(doe|trek|draag|neem|pak) (ik )?(dit|deze|hem|die|zo)\b|\bik (ga )?(voor )?(dit|deze|die)( \w+)* (aan|dragen|pakken)$|heb (dit|deze|ik dit) (nu |vandaag )?aan|wear(ing)? (this|it)|(this|these).*(i'm|i am|i'll be) wearing|i'll wear|(going|go) with (this|it)|put(ting)? this on|(deze|dit) (outfit |look )?wordt (het|hem)|(dit|deze) (is|wordt|combinatie|outfit|look).*(mijn|voor nu|vandaag)|^(dit|deze) (is|wordt) wat ik|\brock this|outfit for today, done|this .*(is|as) (my|the) .*(today|outfit|look|one)/;
  const keeping = /\b(bewaar|bewaren|onthoud|onthouden|opslaan|save|bookmark|remember|favoriet(en)?|favou?rites?|vergeten|vastleggen)\b|sla (dit|deze|hem|die|m|'m|de)( \w+)? op|\bkeep (this|it|that)\b|(moet|wil) (ik )?(dit|deze).*(houden|niet kwijt)/;
  if (has(soiled) && !has(/(niet|geen) (meer )?(in de was|vies|vuil)|(uit|van) de was|weer schoon|out of the/)) order.act = "wash";
  else if (has(washed)) order.act = "clean";
  else if (has(keeping)) order.act = "save";
  else if (has(wearing) && !order.avoid.length && !named && !has(/\b(wat|what|welke|which)\b.*\?|^(wat|what|welke|which)\b/)) order.act = "wear";
  else if (named && has(/\b(waar (is|zijn|hangt|hangen|staat|staan)|where('s| is| are))\b/)) order.act = "show";
  else if (named && mine && !has(look) && has(/\b(laat|toon|show)\b.*(zien|\bme\b|kast|closet)/)) order.act = "show";
  else if (named && !has(look) && !order.keep.length && (has(/\b(kopen|koop|buy|shop(pen)?|toevoegen|voeg|add|gezocht|webshop|winkels?|stores?|in stock|bestellen|order|aanschaffen)\b/) || (!mine && has(/\b(zoek|zoeken|vind|vinden|find|search|looking for|op zoek|nieuwe?|new|nodig|need|hang|(kijk|kijken) naar|laat .*zien|show|browse)\b/)))) order.act = "search";
  else if (named && !has(/\b(mijn|m'n|my|met|with)\b/) && !has(look) && !order.occasion && !order.day && !order.keep.length && !order.avoid.length) order.open = true;

  if (order.act === "search" || order.act === "show" || order.open) order.query = queryOf(s) || order.want.map(sayWant).join(" ");
  order.clear = order.act !== "outfit" || Boolean(order.day || order.occasion || order.feel || order.wet || order.temperature !== undefined || named || order.avoid.length || order.keep.length) || has(look) || has(/verras|surprise|anders|kies|bedenk|wat (moet|zal|kan|trek|doe) ik|what (should|can|do) i/);
  return order;
}
