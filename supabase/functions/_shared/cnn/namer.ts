// Zegt wat voor kledingstuk er op de foto staat: soort, kleur, patroon en stof.
//
// Een eigen netwerk (ml/train.py), met de laag eronder als vingerafdruk voor het pasmodel (fit/score.ts).
import { bank, type Layer, type Scores, walk } from "./net.ts";
// Van GitHub en niet uit deze map: te groot om te uploaden. Opnieuw getraind? Zie ml/README.md, "Online zetten".
import { FLOATS, SPEC, WEIGHTS_INT8 } from "https://raw.githubusercontent.com/GuusArts/Closeth/50dda5568d2a2feb0d44c2ca88884cb0f6b95481/supabase/functions/_shared/cnn/weights.ts";

interface Spec {
  input: number; types: string[]; colors: string[]; patterns: string[]; materials: string[]; layers: Layer[];
}

export const spec: Spec = JSON.parse(SPEC);
const weights = bank(WEIGHTS_INT8, FLOATS);

/** input: genormaliseerd RGB-beeld (3 x n x n). Geeft ruwe scores per onderdeel. */
export function run(input: Float32Array): Scores {
  const { v, embedding } = walk(spec.layers, weights, { data: input, c: 3, n: spec.input });
  const all = Array.from(v);
  const take = (n: number) => all.splice(0, n);
  return {
    types: take(spec.types.length), colors: take(spec.colors.length),
    patterns: take(spec.patterns.length), materials: take(spec.materials.length), embedding,
  };
}
