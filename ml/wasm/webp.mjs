// Zet de WebP-kern van libwebp (Google, BSD-3; gebouwd door Squoosh/jSquash, Apache-2.0) als tekst in de functies,
// want een los .wasm-bestand gaat bij Supabase niet vanzelf mee.
//   npm pack @jsquash/webp@1.5.0 && tar xzf jsquash-webp-1.5.0.tgz && node ml/wasm/webp.mjs package
import { readFileSync, writeFileSync } from "node:fs";
const from = process.argv[2], to = new URL("../../supabase/functions/_shared/cnn/", import.meta.url);
for (const [name, file] of [["webp_write", "codec/enc/webp_enc_simd.wasm"], ["webp_read", "codec/dec/webp_dec.wasm"]]) {
  const text = readFileSync(`${from}/${file}`).toString("base64");
  writeFileSync(new URL(`${name}.ts`, to), `// Gegenereerd door ml/wasm/webp.mjs uit @jsquash/webp 1.5.0 (libwebp: BSD-3, Copyright 2010 Google Inc.). Niet met de hand aanpassen.\nexport const CODE = "${text}";\n`);
}
