// Vindt de omtrek van het kledingstuk op de foto.
//
// Een eigen netwerk (ml/distill.py) dat het uitknippen heeft geleerd van een veel groter
// model. Het kijkt scherper dan de herkenner: 320 in plaats van 192 punten breed.
import { type Pixels, toInput } from "./image.ts";
import { bank, type Mask, runMask } from "./net.ts";
// Van GitHub en niet uit deze map: te groot om te uploaden. Opnieuw getraind? Zie ml/README.md, "Online zetten".
import { SCISSORS_FLOATS, SCISSORS_INT8, SCISSORS_SPEC } from "https://raw.githubusercontent.com/GuusArts/Closeth/c498c406f347bbbebff72de23fdb0a442ed78e25/supabase/functions/_shared/cnn/scissors_weights.ts";

const net: Parameters<typeof runMask>[0] = JSON.parse(SCISSORS_SPEC);
const weights = bank(SCISSORS_INT8, SCISSORS_FLOATS);

export const outline = (photo: Pixels): Mask => runMask(net, weights, toInput(photo, net.input, true));
