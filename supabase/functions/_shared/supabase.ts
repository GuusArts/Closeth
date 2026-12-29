import { createClient, type SupabaseClient } from "./deps.ts";
import { HttpError } from "./http.ts";

/**
 * Maakt een Supabase-client die handelt namens de ingelogde gebruiker.
 * Alle queries en storage-acties vallen daardoor onder RLS: een gebruiker
 * kan via deze functies nooit bij andermans kleding of foto's.
 */
export async function userClient(req: Request): Promise<{ supabase: SupabaseClient; userId: string }> {
  const { supabase, user } = openClient(req);
  return { supabase, userId: await user };
}

/** Hetzelfde, maar zonder te wachten op de controle van de sessie. Lees alvast wat je nodig hebt met whenSure. */
export function openClient(req: Request): { supabase: SupabaseClient; user: Promise<string> } {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) throw new HttpError(401, "Niet ingelogd");

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } },
  );

  const user = supabase.auth.getUser().then(({ data, error }) => {
    if (error || !data.user) throw new HttpError(401, "Ongeldige sessie");
    return data.user.id;
  });
  return { supabase, user };
}

/** Wat er gelezen is, zodra zeker is dat de sessie klopt. Lezen terwijl we dat nog nakijken mag: RLS bewaakt de gegevens zelf. */
export async function whenSure<T>(user: Promise<string>, reading: Promise<T>): Promise<T> {
  reading.catch(() => {}); // gaat er iets mis, dan telt eerst of de sessie klopte
  await user;
  return reading;
}

/** Telt hoe vaak een gebruiker een AI-actie in de laatste 24 uur heeft gedaan. */
export async function usageLast24h(supabase: SupabaseClient, kind: string): Promise<number> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await supabase
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("kind", kind)
    .gte("created_at", since);
  if (error) throw error;
  return count ?? 0;
}

export async function logUsage(
  supabase: SupabaseClient,
  userId: string,
  kind: "classify" | "tryon" | "shop" | "find",
  usage?: { input_tokens?: number; output_tokens?: number },
) {
  await supabase.from("ai_usage").insert({
    user_id: userId,
    kind,
    input_tokens: usage?.input_tokens ?? null,
    output_tokens: usage?.output_tokens ?? null,
  });
}
