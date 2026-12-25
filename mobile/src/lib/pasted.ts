import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";

/** Wat er op het klembord staat: een gekopieerde foto, of anders tekst (meestal een link). */
export interface Pasted {
  image?: string;
  text?: string;
}

export async function readPasted(): Promise<Pasted> {
  if (await Clipboard.hasImageAsync()) {
    const copied = await Clipboard.getImageAsync({ format: "jpeg", jpegQuality: 0.95 });
    if (copied) {
      const file = new File(Paths.cache, `geplakt-${randomUUID()}.jpg`);
      file.write(copied.data.replace(/^data:[^,]+,/, ""), { encoding: "base64" });
      return { image: file.uri };
    }
  }
  return { text: await Clipboard.getStringAsync() };
}
