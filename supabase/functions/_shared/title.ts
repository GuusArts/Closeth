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

export interface Hint { type?: string; color?: string; material?: string }

export function readTitle(title: string): Hint {
  const t = title.toLowerCase(), find = (list: [RegExp, string][]) => list.find(([re]) => re.test(t))?.[1];
  // Staan er meer soorten in ("shirt met spijkerjas-look"), dan telt de eerste uit de lijst.
  return { type: find(TYPES), color: find(COLORS), material: find(MATERIALS) };
}

/** Productnaam zonder merk ervoor en maat, kleurcode of winkelnaam erachter. */
export function tidyTitle(title: string, brand?: string | null): string {
  let t = title.replace(/\s+/g, " ").split(/\s[|•–—]\s/)[0].trim();
  if (brand && t.toLowerCase().startsWith(brand.toLowerCase() + " ")) t = t.slice(brand.length).replace(/^[\s:,-]+/, "");
  t = t.replace(/\s+-\s+(maat|size)\b.*$/i, "").trim() || title.trim();
  if (t.length > 60) t = t.slice(0, 60).replace(/\s+\S*$/, "");
  return t[0].toUpperCase() + t.slice(1);
}
