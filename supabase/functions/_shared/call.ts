import { HttpError } from "./http.ts";

/**
 * Roept een andere functie aan namens dezelfde gebruiker (auth = de Authorization-kop van het verzoek).
 * Landen er twee op dezelfde server, dan kan de rekentijd op raken; even later gaat het wel.
 */
export async function call<T>(name: string, auth: string, body: ArrayBufferView<ArrayBuffer> | Record<string, unknown>, { query, tries = 4, sorry }: { query?: Record<string, string>; tries?: number; sorry: string }): Promise<T> {
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/${name}${query ? `?${new URLSearchParams(query)}` : ""}`, raw = ArrayBuffer.isView(body);
  const headers = { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY")!, "Content-Type": raw ? "application/octet-stream" : "application/json" };
  for (let turn = 0; turn < tries; turn++) {
    if (turn) await new Promise((r) => setTimeout(r, 300 + Math.random() * 900 * turn));
    const res = await fetch(url, { method: "POST", headers, body: raw ? body : JSON.stringify(body) });
    if (res.ok) return await res.json();
    const why = await res.text();
    console.error(`${name} mislukt`, res.status, why.slice(0, 200));
    if (res.status < 500 && res.status !== 429) break;
  }
  throw new HttpError(503, sorry);
}
