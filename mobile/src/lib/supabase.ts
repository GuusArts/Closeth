import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error(
    "EXPO_PUBLIC_SUPABASE_URL en EXPO_PUBLIC_SUPABASE_ANON_KEY ontbreken (zie mobile/.env.example)",
  );
}

/** Waar je login op dit toestel staat. Dezelfde naam als supabase-js zelf kiest: zo blijft iedereen ingelogd. */
export const SESSION_KEY = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;

export const supabase = createClient(url, anonKey, {
  auth: {
    storageKey: SESSION_KEY,
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/** Hier staan de edge functions. */
export const FUNCTIONS = `${url}/functions/v1`;

/** Kan iemand hier een nieuw account maken? Dat staat uit (supabase/config.toml), en dan hoort er ook geen knop voor te staan. */
export const signupOpen = (): Promise<boolean> =>
  fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } })
    .then((res) => res.json())
    .then((s: { disable_signup?: boolean }) => s.disable_signup === false)
    .catch(() => false);

// Alleen tokens verversen als de app op de voorgrond staat.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
