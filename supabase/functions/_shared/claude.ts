import { Anthropic } from "./deps.ts";
import { HttpError } from "./http.ts";

export const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

/**
 * Model is instelbaar via de secret CLAUDE_MODEL. Standaard Claude Opus 5.5
 * (beste kwaliteit). Voor lagere kosten kun je bijvoorbeeld
 * `claude-haiku-5-5` instellen; zie docs/ARCHITECTUUR.md voor de afweging.
 */
export const CLAUDE_MODEL = Deno.env.get("CLAUDE_MODEL") ?? "claude-opus-5-5";

/**
 * Gemeenschappelijke request-opties. Bij een veiligheidsweigering laat de API
 * het verzoek automatisch opnieuw draaien op een geschikt terugvalmodel
 * (server-side fallbacks). Alleen geldig voor modellen die dit ondersteunen.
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
