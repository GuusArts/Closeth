// Leest uit de productnaam van een winkel wat voor kledingstuk het is.
// Een winkel weet dat zeker; het netwerk hoeft dan niet te raden op een foto met een model erbij.

// Volgorde telt: "sweatshirt" en "overhemd" staan voor "shirt", "spijkerjas" voor "jeans".
const TYPES: [RegExp, string][] = [
  [/\b(body ?warmer|gilet|waistcoat|puffer vest|steppweste)\b/, "bodywarmer"],
  [/\b(winterjas|parka|puffer|donsjas|down jacket|wollen jas|overcoat|peacoat|wool coat|wintermantel)\b/, "winterjas"],
  [/\b(blazer|colbert|sakko|suit jacket)\b/, "blazer"],
  [/(jas|jack|jacket|coat|trench|mantel|jacke|bomber|windbreaker|overshirt)\b/, "jas"],
  [/\b(jeans?|spijkerbroek|denim (pants|broek))\b/, "jeans"],
  [/\b(shorts?|korte broek|bermuda|zwembroek|badeshorts)\b/, "korte_broek"],
  [/\b(leggings?|tights|jogging(broek)?|joggers?|sweat ?pants|trainingsbroek|track ?pants)\b/, "legging"],
  [/(broek|pantalon|chinos?|trousers|\bpants|cargo|hose)\b/, "broek"],
  [/(jurk|jurkje|dress|kleid|jumpsuit)\b/, "jurk"],
  [/(rok|rokje|skirt)\b/, "rok"],
  [/(hoodie|hooded sweat\w*|capuchontrui|kapuzenpullover)\b/, "hoodie"],
  [/(vest|cardigan|strickjacke)\b/, "vest"],
  [/(trui|sweater|sweatshirt|pullover|jumper|coltrui|turtleneck|crewneck|knit)\b/, "trui"],
  [/(overhemd|button[- ]?down|oxford shirt|flanel|flannel|linen shirt|hemd)\b/, "overhemd"],
  [/\b(blouse|bluse)\b/, "blouse"],
  [/\b(tank ?top|singlet|crop ?top|topje|hemdje|camisole)\b/, "top"],
  [/(t-?shirt|tee|polo|poloshirt|longsleeve|long sleeve|shirt)\b/, "tshirt"],
  [/\b(sneakers?|trainers|hardloopschoen(en)?|running shoes?|gymschoen(en)?)\b/, "sneakers"],
  [/\b(laars|laarzen|boots?|chelsea|enkellaars(jes)?|stiefel)\b/, "laarzen"],
  [/\b(sandaal|sandalen|sandals?|slippers?|birkenstock|flip ?flops?)\b/, "sandalen"],
  [/\b(hakken|pumps?|heels?|stiletto)\b/, "hakken"],
  [/\b(loafers?|veterschoen(en)?|instappers?|brogues?|derby|derbies|mocassins?|nette schoen(en)?|schoen(en)?|shoes?)\b/, "nette_schoenen"],
  [/\b(pet|cap|muts|beanie|hoed|hat|bucket hat|mütze)\b/, "pet"],
  [/(tas|\bbag|rugzak|backpack|tote|clutch|shopper)\b/, "tas"],
  [/\b(riem|belt|gürtel)\b/, "riem"],
  [/\b(horloge|watch|uhr)\b/, "horloge"],
  [/(zonnebril|sunglasses|sonnenbrille)\b/, "zonnebril"],
  [/(sjaal|scarf|schal|bandana)\b/, "sjaal"],
  [/\b(ketting|armband|ring|oorbellen|oorringen|necklace|bracelet|earrings?)\b/, "sieraad"],
];
const COLORS: [RegExp, string][] = [
  [/(zwarte?|\bblack|schwarz)\b/, "zwart"], [/\b(wit|witte|white|ecru|off-?white|crème|creme|cream|weiß|ivory)\b/, "wit"],
  [/(grijze?|grijs|\bgr[ae]y|grau|antraciet|charcoal|melange)\b/, "grijs"], [/(blauwe?|\bblue|\bnavy|blau|\bindigo|marine)\b/, "blauw"],
  [/(groene?|\bgreen|olijf|olive|khaki|kaki|mint|grün)\b/, "groen"], [/\b(rode|rood|donkerrood|red|bordeaux|burgundy|rot)\b/, "rood"],
  [/(bruine?|\bbrown|camel|cognac|taupe|braun|chocolate)\b/, "bruin"], [/\b(beige|zand|sand|stone|tan)\b/, "beige"],
  [/\b(roze|pink|rosa)\b/, "roze"], [/\b(gele?|geel|yellow|gelb|mosterd|mustard)\b/, "geel"], [/\b(oranje|orange)\b/, "oranje"], [/\b(paarse?|purple|lila|lilac|violet)\b/, "paars"],
];
const MATERIALS: [RegExp, string][] = [
  [/\b(katoen(en)?|cotton|baumwolle)\b/, "katoen"], [/\b(wol(len)?|wool|merino\w*|kasjmier|cashmere|wolle)\b/, "wol"],
  [/\b(linnen|linen|leinen)\b/, "linnen"], [/\b(leer|leren|leather|leder)\b/, "leer"], [/\b(su[èe]de|nubuck)\b/, "suède"],
  [/\b(denim|spijker)/, "denim"], [/\b(zijden?|silk|seide)\b/, "zijde"], [/\bfleece\b/, "fleece"],
];

const PATTERNS: [RegExp, string][] = [
  [/(gestreept|streep|stripe|breton|gestreift)/, "striped"], [/(geruit|\bruit|\bcheck(ed|s)?\b|plaid|tartan|gingham|kariert)/, "checked"],
  [/(bloem|floral|flower|blumen)/, "floral"], [/(luipaard|leopard|panter|zebra|tijger|\btiger|slangenprint|snake ?skin|dierenprint|animal print|cheetah)/, "animal"],
  [/(\bstip|\bdots?\b|dotted|polka|gepunktet)/, "dotted"], [/(camouflage|\bcamo\b)/, "camouflage"], [/(opdruk|\bgraphic|\bprint\b)/, "graphic"], [/\b(effen|plain|solid)\b/, "solid"],
];

export interface Hint { type?: string; color?: string; material?: string; pattern?: string; /** Dit komt uit de naam bij een winkel. */ shop?: boolean; /** Welk stuk van de foto het is (cnn/parts.ts). */ piece?: string }

export function readTitle(title: string): Hint {
  const t = title.toLowerCase(), find = (list: [RegExp, string][]) => list.find(([re]) => re.test(t))?.[1];
  // Staan er meer soorten in ("shirt met spijkerjas-look"), dan telt de eerste uit de lijst.
  // Van kleuren telt degene die het eerst genoemd wordt: "White Black Gum" is een witte schoen.
  const color = COLORS.map(([re, name]) => ({ at: t.search(re), name })).filter((c) => c.at >= 0).sort((a, b) => a.at - b.at)[0]?.name;
  return { type: find(TYPES), color, material: find(MATERIALS), pattern: find(PATTERNS), shop: true };
}

/** Productnaam zonder merk ervoor en maat, kleurcode of winkelnaam erachter. */
export function tidyTitle(title: string, brand?: string | null): string {
  // "Miss | Wollen jas": het deel waar het kledingstuk in staat telt, niet de naam ervoor.
  const parts = title.replace(/\s+/g, " ").split(/\s[|•–—]\s/).map((p) => p.trim()).filter(Boolean);
  let t = parts.find((p) => readTitle(p).type) ?? parts[0] ?? title.trim();
  if (brand && t.toLowerCase().startsWith(brand.toLowerCase() + " ")) t = t.slice(brand.length).replace(/^[\s:,-]+/, "");
  // Maten horen er niet bij: "Jeans - 32W x 32L - Medium" en "Hoodie xxl" zijn een jeans en een hoodie.
  const size = String.raw`(?:(?:maat|size)\b.*|\d{2}w? ?[x/] ?\d{2}l?|(?:x{0,4}[sl]|m|small|medium|large|\d?x-?large|one size))`;
  const end = new RegExp(String.raw`\s+-\s+${size}$|\s+(?:maat|size)\s+\S+$|\s+x{1,4}[sl]$`, "i");
  for (let n = 0; n < 4 && end.test(t); n++) t = t.replace(end, "");
  t = t.replace(/[\s:,-]+$/, "").trim() || title.trim();
  if (t.length > 60) t = t.slice(0, 60).replace(/\s+\S*$/, "").replace(/[\s:,-]+$/, "");
  return t[0].toUpperCase() + t.slice(1);
}
