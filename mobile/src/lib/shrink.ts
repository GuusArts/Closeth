import { decode } from "base64-arraybuffer";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { Part } from "./types";

/** Maakt van een foto een JPEG van hooguit maxWidth breed, eventueel van alleen een deel ervan. undefined als dat niet lukt. */
export async function shrink(uri: string, maxWidth: number, part?: Part): Promise<ArrayBuffer | undefined> {
  let ref = await ImageManipulator.manipulate(uri).renderAsync();
  if (part) {
    const [x, y, w, h] = part, { width, height } = ref;
    ref = await ImageManipulator.manipulate(ref).crop({ originX: Math.floor(x * width), originY: Math.floor(y * height), width: Math.max(1, Math.floor(w * width)), height: Math.max(1, Math.floor(h * height)) }).renderAsync();
  }
  // Alleen verkleinen: een kleine foto opblazen maakt hem niet scherper.
  if (ref.width > maxWidth) ref = await ImageManipulator.manipulate(ref).resize({ width: maxWidth }).renderAsync();
  const { base64 } = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  return base64 ? decode(base64) : undefined;
}
