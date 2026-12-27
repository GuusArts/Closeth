// Wat de app de vorige keer liet zien. Dat staat er bij het openen meteen weer; intussen halen we op de achtergrond het nieuwste op.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { supabase } from "./supabase";

const NAMES = ["items", "winkel", "outfits", "profiel", "dagen", "start", "oordelen"] as const;
export type Kept = (typeof NAMES)[number];
const PREFIX = "closeth.vorige.", OWNER = `${PREFIX}van`;
const BROWSER = Platform.OS === "web" && typeof localStorage !== "undefined";
const texts = new Map<Kept, string>();

if (BROWSER) {
  try {
    for (const n of NAMES) {
      const text = localStorage.getItem(PREFIX + n);
      if (text) texts.set(n, text);
    }
  } catch {
    // Geen opslag: dan begint de app leeg, zoals de eerste keer.
  }
} else {
  // Op een telefoon komt de opslag iets later; wat dan al nieuw is, blijft staan.
  Promise.all(NAMES.map(async (n) => {
    const text = await AsyncStorage.getItem(PREFIX + n);
    if (text && !texts.has(n)) texts.set(n, text);
  })).catch(() => undefined);
}

function store(key: string, text: string | null) {
  if (!BROWSER) return void (text === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, text)).catch(() => undefined);
  try {
    if (text === null) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
  } catch {
    // Opslag vol: liever niets dan iets ouds.
    localStorage.removeItem(key);
  }
}

export const keptText = (name: Kept) => texts.get(name);
export function kept<T>(name: Kept): T | undefined {
  try {
    return JSON.parse(texts.get(name) ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
}
/** null vergeet het. */
export function keep(name: Kept, value: unknown, text = value === null ? null : JSON.stringify(value)) {
  if ((texts.get(name) ?? null) === text) return;
  if (text === null) texts.delete(name);
  else texts.set(name, text);
  store(PREFIX + name, text);
}

/** Bij uitloggen, of als er iemand anders inlogt: je kast hoort niet achter te blijven. */
supabase.auth.onAuthStateChange((event, session) => {
  if (event !== "SIGNED_OUT" && !session) return;
  const now = session?.user.id ?? "", before = BROWSER ? (localStorage.getItem(OWNER) ?? "") : now;
  if (event === "SIGNED_OUT" || before !== now) NAMES.forEach((n) => keep(n, null));
  if (BROWSER && before !== now) store(OWNER, now || null);
});
