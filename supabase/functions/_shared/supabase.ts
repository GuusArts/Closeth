import { createClient, type SupabaseClient } from "./deps.ts";
import { HttpError } from "./http.ts";

/**
 * Maakt een Supabase-client die handelt namens de ingelogde gebruiker.
 * Alle queries en storage-acties vallen daardoor onder RLS: een gebruiker
 * kan via deze functies nooit bij andermans kleding of foto's.
 */
export async function userClient(req: Request): Promise<{ supabase: SupabaseClient; userId: string }> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) throw new HttpError(401, "Niet ingelogd");

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } },
  );

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new HttpError(401, "Ongeldige sessie");
  return { supabase, userId: data.user.id };
}

export async function downloadAsBase64(
  supabase: SupabaseClient,
  bucket: string,
  path: string,
): Promise<{ data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }> {
  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error || !data) throw new HttpError(404, `Afbeelding niet gevonden: ${path}`);
  const bytes = new Uint8Array(await data.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const type = data.type;
  const mediaType = type === "image/png" || type === "image/webp" ? type : "image/jpeg";
  return { data: btoa(binary), mediaType };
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
  kind: "classify" | "generate" | "tryon" | "shop",
  usage?: { input_tokens?: number; output_tokens?: number },
) {
  await supabase.from("ai_usage").insert({
    user_id: userId,
    kind,
    input_tokens: usage?.input_tokens ?? null,
    output_tokens: usage?.output_tokens ?? null,
  });
}
