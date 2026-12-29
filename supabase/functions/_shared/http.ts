export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  // Een browser vraagt eerst of hij mag. Dat hoeft maar eens per twee uur (langer onthoudt geen browser het).
  "Access-Control-Max-Age": "7200",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Wrapt een handler met CORS, foutafhandeling en JSON-respons. */
export function serve(handler: (req: Request) => Promise<unknown>) {
  Deno.serve(async (req) => {
    // Hiermee maakt de app een functie ook alvast wakker (wake in mobile/src/lib/api.ts).
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    try {
      return json(await handler(req));
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: "Interne fout" }, 500);
    }
  });
}
