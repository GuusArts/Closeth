// Iets pakken om mee te zoeken: een foto, of wat er op je klembord staat.
import { Platform } from "react-native";
import { Alert } from "./alert";
import { errorMessage, pickImages, type PickSource } from "./api";
import { readPasted } from "./pasted";
import type { Grabbed } from "./quick";

async function pick(source: PickSource): Promise<Grabbed | undefined> {
  try {
    const [photo] = await pickImages(source, 1);
    return photo ? { photo } : undefined;
  } catch (err) {
    return { note: errorMessage(err) };
  }
}

/** Een foto van het stuk, of een schermafdruk. undefined: toch maar niet. */
export function grabPhoto(): Promise<Grabbed | undefined> {
  // Een telefoonbrowser vraagt zelf al of je de camera of je foto's wilt.
  if (Platform.OS === "web") return pick("library");
  return new Promise((ok) =>
    Alert.alert("Zoek met een foto", "Van het stuk zelf, of een schermafdruk uit een winkel.", [
      { text: "Camera", onPress: () => ok(pick("camera")) },
      { text: "Galerij", onPress: () => ok(pick("library")) },
      { text: "Annuleren", style: "cancel", onPress: () => ok(undefined) },
    ]),
  );
}

/** Een gekopieerde link of foto. */
export async function grabPasted(): Promise<Grabbed> {
  try {
    const { image, text } = await readPasted();
    if (image) return { photo: image };
    if (text?.trim()) return { query: text.trim().slice(0, 1500) };
    return { note: "Er is nog niets gekopieerd. Kopieer een link of een foto uit een winkel en tik nog eens." };
  } catch {
    return { note: "Plakken mag niet van je browser. Houd het zoekveld ingedrukt en kies Plak." };
  }
}
