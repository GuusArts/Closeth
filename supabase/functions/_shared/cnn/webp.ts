// Bewaart een uitsnede als WebP. Je ziet geen verschil met PNG, maar hij is ruim vijf keer zo licht: je kast staat er
// sneller, ook met weinig bereik. Zie ml/README.md, "Uitknippen".
import decode, { init as initRead } from "npm:@jsquash/webp@1.5.0/decode.js";
import encode, { init as initWrite } from "npm:@jsquash/webp@1.5.0/encode.js";
import { bytes } from "./bytes.ts";
import { CODE } from "./webp_write.ts";
import type { Sheet } from "./wipe.ts";

const load = (code: string) => new WebAssembly.Module(bytes(code) as BufferSource);
let write: Promise<unknown> | undefined, read: Promise<unknown> | undefined;

// method 2: half zo veel rekentijd als 4, en maar 3% groter.
const LOOK = { quality: 86, alpha_quality: 90, method: 2 };

/** raw: elke rij begint met een byte die we overslaan, zoals overal in cutout.ts. */
export async function webp({ raw, width, height }: Sheet): Promise<Uint8Array> {
  await (write ??= initWrite(load(CODE)));
  const data = new Uint8ClampedArray(width * height * 4), line = width * 4;
  for (let y = 0; y < height; y++) data.set(raw.subarray(y * (line + 1) + 1, (y + 1) * (line + 1)), y * line);
  return new Uint8Array(await encode({ data, width, height } as ImageData, LOOK));
}

export const isWebp = (b: Uint8Array) => b.length > 30 && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45;

export async function readWebp(file: Uint8Array): Promise<Sheet> {
  // Alleen nodig als je iets wegveegt, dus pas dan laden.
  await (read ??= import("./webp_read.ts").then((m) => initRead(load(m.CODE))));
  const { data, width, height } = await decode(file.slice().buffer), line = width * 4, raw = new Uint8Array(height * (line + 1));
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * line, (y + 1) * line), y * (line + 1) + 1);
  return { raw, width, height };
}
