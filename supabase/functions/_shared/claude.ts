import { Anthropic } from "./deps_ai.ts";
import { HttpError } from "./http.ts";

const API_KEY = Deno.env.get("ANTHROPIC_API_KEY");

/** Zonder API-sleutel draait de app in gratis modus (handmatig + regels). */
export const claudeConfigured = Boolean(API_KEY);

let client: Anthropic | undefined;
export function anthropic(): Anthropic {
  if (!API_KEY) throw new HttpError(503, "AI is niet geconfigureerd (ANTHROPIC_API_KEY ontbreekt)");
  client ??= new Anthropic({ apiKey: API_KEY });
  return client;
}

/**
 * Model is instelbaar via de secret CLAUDE_MODEL. Standaard Claude Haiku 5.5:
 * het goedkoopste model (fracties van een cent per kledingstuk), ruim genoeg
 * voor persoonlijk gebruik. Voor de hoogste kwaliteit: `claude-opus-5-5`.
 */
export const CLAUDE_MODEL = Deno.env.get("CLAUDE_MODEL") ?? "claude-haiku-5-5";

/**
 * Bij een veiligheidsweigering laat de API het verzoek automatisch opnieuw
 * draaien op een geschikt terugvalmodel (server-side fallbacks). Alleen voor
 * modellen die dit ondersteunen; Haiku heeft geen server-side fallback.
 */
export function fallbackOptions() {
  const supported = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"];
  if (!supported.includes(CLAUDE_MODEL)) return {};
  return {
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default" as const,
  };
}

export function assertNotRefused(message: { stop_reason: string | null }) {
  if (message.stop_reason === "refusal") {
    throw new HttpError(422, "De AI kon dit verzoek niet verwerken.");
  }
  if (message.stop_reason === "max_tokens") {
    throw new HttpError(502, "Het AI-antwoord was onvolledig, probeer het opnieuw.");
  }
}
