import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { SESSION_KEY, supabase } from "./supabase";

interface AuthState {
  session: Session | null;
  loading: boolean;
}

const AuthContext = createContext<AuthState>({ session: null, loading: true });

/** Je login zoals die op dit toestel staat, ook als hij eerst ververst moet worden. Na uitloggen is hij weg. */
async function stored(): Promise<Session | null> {
  try {
    const session = JSON.parse((await AsyncStorage.getItem(SESSION_KEY)) ?? "null") as Session | null;
    return session?.user?.id && session.refresh_token ? session : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });

  useEffect(() => {
    let settled = false, gone = false;
    const settle = (session: Session | null) => {
      if (gone) return;
      settled = true;
      setState({ session, loading: false });
    };
    // Niet wachten op de server: is je login een uur oud, dan ververst supabase hem terwijl je kast er al staat.
    stored().then((session) => {
      if (session && !settled) settle(session);
    });
    // Geen sessie kan ook betekenen: geen bereik. Dan ben je niet uitgelogd, en telt wat er op je toestel staat.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) settle(session);
      else stored().then(settle);
    });
    return () => {
      gone = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

/** Id van de ingelogde gebruiker; alleen gebruiken binnen het afgeschermde deel van de app. */
export function useUserId(): string {
  const { session } = useAuth();
  if (!session) throw new Error("Geen sessie");
  return session.user.id;
}
