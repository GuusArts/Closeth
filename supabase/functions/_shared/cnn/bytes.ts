// Los van net.ts, zodat wie alleen dit nodig heeft niet ook de gewichten van de herkenner laadt.
/** Van base64 naar bytes. */
export function bytes(b64: string): Uint8Array {
  // Ingebouwd waar dat kan; anders zelf, in blokken van vier tekens (sneller dan atob bij megabytes).
  const native = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array }).fromBase64;
  if (native) return native.call(Uint8Array, b64);
  const text = new TextEncoder().encode(b64), code = new Uint8Array(128);
  for (let i = 0; i < 64; i++) code["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".charCodeAt(i)] = i;
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0, out = new Uint8Array(text.length / 4 * 3 - pad);
  for (let i = 0, o = 0; i < text.length; i += 4) {
    const v = code[text[i]] << 18 | code[text[i + 1]] << 12 | code[text[i + 2]] << 6 | code[text[i + 3]];
    out[o++] = v >> 16; out[o++] = v >> 8; out[o++] = v;
  }
  return out;
}
