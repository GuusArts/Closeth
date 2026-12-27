import { Platform } from "react-native";

/** Staat er een nieuwere versie online? Een app op je beginscherm blijft anders dagen in de oude hangen. */
export async function isOutdated(): Promise<boolean> {
  if (Platform.OS !== "web") return false;
  const mine = document.querySelector('script[src*="/entry-"]')?.getAttribute("src");
  if (!mine) return false;
  try {
    const page = await fetch("/", { cache: "no-store" });
    const text = page.ok ? await page.text() : "";
    return text.includes("/entry-") && !text.includes(mine);
  } catch {
    return false;
  }
}

export const startOver = () => window.location.replace("/");
