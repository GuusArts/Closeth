import * as Linking from "expo-linking";
import { Platform } from "react-native";

/** Opent een pagina naast de app. false als de browser het venster tegenhoudt (dat mag alleen direct na een tik). */
export function openOutside(url: string): boolean {
  if (Platform.OS !== "web") {
    Linking.openURL(url);
    return true;
  }
  const page = window.open(url, "_blank");
  if (page) page.opener = null;
  return page !== null;
}
