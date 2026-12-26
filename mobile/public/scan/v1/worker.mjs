// Leest labels terwijl de camera loopt, naast de app zelf, zodat het beeld vloeiend blijft. Er gaat geen beeld het toestel uit.
//
// Erin: { id, data (RGBA), width, height }. Eruit: { id, bars } en daarna { id, lines }. Tussendoor { part } met hoe ver het laden is.
// De streepjescodes zijn klein en kunnen meteen; het lezen van tekst laadt daarna, en staat de volgende keer al op het toestel.
import { prepareZXingModule, readBarcodes } from "./bars.mjs";
import { makeReader } from "./reader.mjs";

const at = (name) => new URL(name, import.meta.url).href;
/** Zo groot is alles uitgepakt, om te kunnen zeggen hoe ver het is. */
const SIZES = { "ort.wasm": 14848852, "read.ort": 4530048, "find.ort": 1882568 }, ALL = Object.values(SIZES).reduce((a, b) => a + b, 0);
const FORMATS = ["EAN13", "EAN8", "UPCA", "UPCE", "Code128", "QRCode", "DataMatrix"];
let got = 0, told = 0, read;

async function load(name) {
  const res = await fetch(at(name));
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const out = new Uint8Array(SIZES[name]), from = res.body.getReader();
  let n = 0;
  for (;;) {
    const { done, value } = await from.read();
    if (done) break;
    out.set(value, n);
    n += value.length;
    got += value.length;
    if (got / ALL - told > 0.01) postMessage({ part: (told = got / ALL) });
  }
  if (n !== out.length) throw new Error(`${name}: ${n} van ${out.length}`);
  return out;
}

const bars = fetch(at("bars.wasm"))
  .then((r) => r.arrayBuffer())
  .then((wasmBinary) => prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true }));

async function start() {
  const [ort, wasm, find, letters, words] = await Promise.all([import("./ort.mjs"), load("ort.wasm"), load("find.ort"), load("read.ort"), fetch(at("words.txt")).then((r) => r.text())]);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = wasm.buffer;
  const made = await makeReader(ort, { find, read: letters, words });
  // Een keer droog lezen: dan is het eerste echte beeld niet het traagste.
  await made({ data: new Uint8ClampedArray(320 * 160 * 4).fill(255), width: 320, height: 160 }).catch(() => undefined);
  read = made;
  postMessage({ part: 1, ready: true });
}
start().catch((err) => postMessage({ failed: String(err?.message ?? err) }));

onmessage = async ({ data: { id, data, width, height, text } }) => {
  const image = { data: new Uint8ClampedArray(data), width, height, colorSpace: "srgb" };
  try {
    await bars;
    const found = await readBarcodes(image, { formats: FORMATS, tryHarder: true, maxNumberOfSymbols: 3 });
    postMessage({ id, bars: found.filter((f) => f.isValid).map((f) => ({ text: f.text, kind: f.format })) });
  } catch {
    postMessage({ id, bars: [] });
  }
  try {
    postMessage({ id, lines: read && text ? (await read(image, { most: 28 })).map(({ text, sure, x, y, w, h, ux, uy }) => ({ text, sure, x, y, w, h, ux, uy })) : [] });
  } catch {
    postMessage({ id, lines: [] });
  }
};
