// Vindt de omtrek van het kledingstuk op de foto.
//
// Een eigen netwerk (ml/distill.py) dat het uitknippen heeft geleerd van een veel groter
// model. Het kijkt scherper dan de herkenner: 320 in plaats van 192 punten breed.
import { type Pixels, toInput } from "./image.ts";
import { bank, type Mask, runMask } from "./net.ts";
import { SCISSORS_FLOATS, SCISSORS_INT8, SCISSORS_SPEC } from "./scissors_weights.ts";

const net: Parameters<typeof runMask>[0] = JSON.parse(SCISSORS_SPEC);
const weights = bank(SCISSORS_INT8, SCISSORS_FLOATS);

export const outline = (photo: Pixels): Mask => runMask(net, weights, toInput(photo, net.input, true));
