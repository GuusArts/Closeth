// Zegt per punt van de foto welk soort kleding daar zit: broek, sok, schoen, jas (parts.ts maakt daar losse stukken van).
//
// Een eigen netwerk (ml/train_kinds.py). Het uitknippen (scissors.ts) ziet iemand met een broek en schoenen aan als een
// stuk; dit houdt ze uit elkaar.
import { type Pixels, toInput } from "./image.ts";
import { bank, type Mask, runMask } from "./net.ts";
// Van GitHub en niet uit deze map: te groot om te uploaden. Opnieuw getraind? Zie ml/README.md, "Online zetten".
import { KINDS_FLOATS, KINDS_INT8, KINDS_SPEC } from "https://raw.githubusercontent.com/GuusArts/Closeth/c498c406f347bbbebff72de23fdb0a442ed78e25/supabase/functions/_shared/cnn/kinds_weights.ts";

const net: Parameters<typeof runMask>[0] = JSON.parse(KINDS_SPEC);
const weights = bank(KINDS_INT8, KINDS_FLOATS);

/** Per soort (in de volgorde van PARTS) de scores van alle punten, soort na soort. */
export const kindsOf = (photo: Pixels): Mask => runMask(net, weights, toInput(photo, net.input, true));
