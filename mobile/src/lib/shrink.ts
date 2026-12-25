import { decode } from "base64-arraybuffer";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

/** Maakt van een foto een JPEG van hooguit maxWidth breed. undefined als dat niet lukt. */
export async function shrink(uri: string, maxWidth: number): Promise<ArrayBuffer | undefined> {
  let ref = await ImageManipulator.manipulate(uri).renderAsync();
  // Alleen verkleinen: een kleine foto opblazen maakt hem niet scherper.
  if (ref.width > maxWidth) ref = await ImageManipulator.manipulate(ref).resize({ width: maxWidth }).renderAsync();
  const { base64 } = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  return base64 ? decode(base64) : undefined;
}
