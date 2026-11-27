// Eén laag voor alle AI-aanroepen, met meerdere providers en automatische terugval.
//
// Providers (de eerste met een sleutel wordt eerst geprobeerd; faalt hij,
// bijvoorbeeld door een op quotum, dan volgt de volgende):
//   gemini      GEMINI_API_KEY      gratis tier (Google AI Studio), Flash-modellen met beeld
//   openrouter  OPENROUTER_API_KEY  gratis ":free"-modellen met beeld via OpenRouter
//   claude      ANTHROPIC_API_KEY   betaald, hoogste kwaliteit
//
// Volgorde aanpassen kan met AI_PROVIDERS, bijv. "claude,gemini".
// Zonder sleutels draait de app in gratis modus (handmatig + regelgenerator).
import { betaZodOutputFormat, z } from "./deps.ts";
import { anthropic, assertNotRefused, CLAUDE_MODEL, fallbackOptions } from "./claude.ts";
import { HttpError } from "./http.ts";

export type ProviderName = "gemini" | "openrouter" | "claude";

export interface AiImage {
  data: string; // base64
  mediaType: "image/jpeg" | "image/png" | "image/webp";
}

export interface AiRequest<T> {
  system: string;
  prompt: string;
  image?: AiImage;
  schema: z.ZodType<T>;
  /** Gevoelig voor redeneren (outfits) of eenvoudig (classificatie). */
  effort: "low" | "medium";
  maxTokens: number;
  /** Optioneel: ruwe JSON opschonen vóór validatie (voor minder strikte gratis modellen). */
  normalize?: (raw: unknown) => unknown;
}

export interface AiResult<T> {
  data: T;
  provider: ProviderName;
  model: string;
  usage?: { input_tokens?: number; output_tokens?: number };
}

const KEYS: Record<ProviderName, string | undefined> = {
  gemini: Deno.env.get("GEMINI_API_KEY"),
  openrouter: Deno.env.get("OPENROUTER_API_KEY"),
  claude: Deno.env.get("ANTHROPIC_API_KEY"),
};

const DEFAULT_ORDER: ProviderName[] = ["gemini", "openrouter", "claude"];

export function configuredProviders(): ProviderName[] {
  const custom = Deno.env.get("AI_PROVIDERS");
  const order = custom
    ? custom.split(",").map((s) => s.trim().toLowerCase()).filter((s): s is ProviderName =>
      (DEFAULT_ORDER as string[]).includes(s)
    )
    : DEFAULT_ORDER;
  return order.filter((p) => Boolean(KEYS[p]));
}

export const aiConfigured = () => configuredProviders().length > 0;

/** Probeert de providers op volgorde; geeft het eerste geldige resultaat. */
export async function generateStructured<T>(req: AiRequest<T>): Promise<AiResult<T>> {
  const providers = configuredProviders();
  if (providers.length === 0) throw new HttpError(503, "Er is geen AI-provider ingesteld");

  const errors: string[] = [];
  for (const provider of providers) {
    try {
      if (provider === "gemini") return await viaGemini(req);
      if (provider === "openrouter") return await viaOpenRouter(req);
      return await viaClaude(req);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`AI-provider ${provider} faalde:`, msg);
      errors.push(`${provider}: ${msg}`);
    }
  }
  throw new HttpError(502, `Geen enkele AI-provider gaf een bruikbaar antwoord (${errors.join(" | ").slice(0, 300)})`);
}

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

/** Haalt het eerste JSON-object uit tekst (modellen zetten er soms ```json omheen). */
function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("Geen JSON in het antwoord");
  return JSON.parse(body.slice(start, end + 1));
}

function validate<T>(req: AiRequest<T>, raw: unknown): T {
  const parsed = req.schema.safeParse(req.normalize ? req.normalize(raw) : raw);
  if (!parsed.success) {
    throw new Error(`Antwoord past niet in het schema: ${parsed.error.issues[0]?.message ?? "onbekend"}`);
  }
  return parsed.data;
}

function jsonSchemaOf<T>(schema: z.ZodType<T>): Record<string, unknown> {
  const s = z.toJSONSchema(schema) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

/** Instructie voor modellen zonder gegarandeerde structured output. */
function jsonInstruction<T>(schema: z.ZodType<T>): string {
  return `\n\nAntwoord uitsluitend met één geldig JSON-object (geen uitleg, geen markdown) volgens dit JSON-schema:\n${
    JSON.stringify(jsonSchemaOf(schema))
  }`;
}

// ---------------------------------------------------------------------------
// Google Gemini (gratis tier)
// ---------------------------------------------------------------------------
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
let geminiModelCache: string | undefined;

/**
 * Kiest automatisch het nieuwste Flash-Lite-model (ruimste gratis quotum),
 * anders het nieuwste Flash-model. Overschrijven kan met GEMINI_MODEL.
 */
async function geminiModel(): Promise<string> {
  const fixed = Deno.env.get("GEMINI_MODEL");
  if (fixed) return fixed.replace(/^models\//, "");
  if (geminiModelCache) return geminiModelCache;

  const res = await fetch(`${GEMINI_BASE}/models?pageSize=200`, {
    headers: { "x-goog-api-key": KEYS.gemini! },
  });
  if (!res.ok) throw new Error(`Gemini-modellen ophalen mislukt (HTTP ${res.status})`);
  const { models = [] } = await res.json() as {
    models?: { name: string; supportedGenerationMethods?: string[] }[];
  };

  const usable = models
    .map((m) => ({ id: m.name.replace(/^models\//, ""), methods: m.supportedGenerationMethods ?? [] }))
    .filter((m) => m.methods.includes("generateContent"))
    .filter((m) => /^gemini-[\d.]+-flash/.test(m.id))
    .filter((m) => !/(image|tts|audio|live|thinking-exp|embedding|native)/.test(m.id));

  const version = (id: string) => parseFloat(id.match(/^gemini-([\d.]+)/)?.[1] ?? "0");
  const stable = (id: string) => (/(preview|exp)/.test(id) ? 0 : 1);
  const rank = (a: { id: string }, b: { id: string }) =>
    version(b.id) - version(a.id) || stable(b.id) - stable(a.id) || a.id.length - b.id.length;

  const lite = usable.filter((m) => m.id.includes("flash-lite")).sort(rank);
  const flash = usable.filter((m) => !m.id.includes("flash-lite")).sort(rank);
  const pick = lite[0]?.id ?? flash[0]?.id;
  if (!pick) throw new Error("Geen geschikt Gemini Flash-model gevonden");
  geminiModelCache = pick;
  return pick;
}

async function viaGemini<T>(req: AiRequest<T>): Promise<AiResult<T>> {
  const model = await geminiModel();
  const parts: Record<string, unknown>[] = [];
  if (req.image) parts.push({ inline_data: { mime_type: req.image.mediaType, data: req.image.data } });
  parts.push({ text: req.prompt });

  const call = (withSchema: boolean) =>
    fetch(`${GEMINI_BASE}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": KEYS.gemini!, "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: req.system + (withSchema ? "" : jsonInstruction(req.schema)) }] },
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseMimeType: "application/json",
          ...(withSchema ? { responseJsonSchema: jsonSchemaOf(req.schema) } : {}),
          maxOutputTokens: req.maxTokens,
          temperature: req.effort === "low" ? 0.2 : 0.7,
        },
      }),
    });

  // Eerst met schema (gegarandeerde structuur); valt dat om, dan met instructie.
  let res = await call(true);
  if (res.status === 400) res = await call(false);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini HTTP ${res.status}${res.status === 429 ? " (gratis quotum op)" : ""}: ${body.slice(0, 200)}`);
  }

  const out = await res.json() as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const cand = out.candidates?.[0];
  if (!cand) throw new Error("Gemini gaf geen antwoord (mogelijk geblokkeerd)");
  if (cand.finishReason === "MAX_TOKENS") throw new Error("Gemini-antwoord was onvolledig");
  const text = (cand.content?.parts ?? []).map((p) => p.text ?? "").join("");

  return {
    data: validate(req, extractJson(text)),
    provider: "gemini",
    model,
    usage: {
      input_tokens: out.usageMetadata?.promptTokenCount,
      output_tokens: out.usageMetadata?.candidatesTokenCount,
    },
  };
}

// ---------------------------------------------------------------------------
// OpenRouter (gratis modellen)
// ---------------------------------------------------------------------------
async function viaOpenRouter<T>(req: AiRequest<T>): Promise<AiResult<T>> {
  // 'openrouter/free' kiest zelf een gratis model dat beeld ondersteunt.
  const model = Deno.env.get("OPENROUTER_MODEL") ?? "openrouter/free";
  const content: Record<string, unknown>[] = [{ type: "text", text: req.prompt }];
  if (req.image) {
    content.push({ type: "image_url", image_url: { url: `data:${req.image.mediaType};base64,${req.image.data}` } });
  }

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${KEYS.openrouter}`,
      "Content-Type": "application/json",
      "X-Title": "Closeth",
    },
    body: JSON.stringify({
      model,
      max_tokens: req.maxTokens,
      temperature: req.effort === "low" ? 0.2 : 0.7,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: req.system + jsonInstruction(req.schema) },
        { role: "user", content },
      ],
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`OpenRouter HTTP ${res.status}${res.status === 429 ? " (gratis limiet bereikt)" : ""}: ${body.slice(0, 200)}`);
  }

  const out = await res.json() as {
    model?: string;
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = out.choices?.[0]?.message?.content ?? "";
  return {
    data: validate(req, extractJson(text)),
    provider: "openrouter",
    model: out.model ?? model,
    usage: { input_tokens: out.usage?.prompt_tokens, output_tokens: out.usage?.completion_tokens },
  };
}

// ---------------------------------------------------------------------------
// Claude (betaald)
// ---------------------------------------------------------------------------
async function viaClaude<T>(req: AiRequest<T>): Promise<AiResult<T>> {
  const content: (
    | { type: "image"; source: { type: "base64"; media_type: AiImage["mediaType"]; data: string } }
    | { type: "text"; text: string }
  )[] = [];
  if (req.image) {
    content.push({ type: "image", source: { type: "base64", media_type: req.image.mediaType, data: req.image.data } });
  }
  content.push({ type: "text", text: req.prompt });

  const message = await anthropic().beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: req.maxTokens,
    ...fallbackOptions(),
    output_config: { effort: req.effort, format: betaZodOutputFormat(req.schema) },
    system: req.system,
    messages: [{ role: "user", content }],
  });
  assertNotRefused(message);
  if (!message.parsed_output) throw new Error("Kon het Claude-antwoord niet lezen");
  return { data: message.parsed_output, provider: "claude", model: CLAUDE_MODEL, usage: message.usage };
}
