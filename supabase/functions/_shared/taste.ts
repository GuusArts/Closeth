// Jouw smaak: combinaties die je goed, niet goed of 'nooit samen' vond.
// Een oordeel over een hele outfit telt ook een beetje mee voor elk paar daarin,
// zodat ook nieuwe combinaties ervan leren.
import type { SupabaseClient } from "./deps.ts";

export interface Verdict { item_ids: string[]; verdict: "like" | "dislike" | "never" }
export interface Taste {
  /** Staan er stukken in die nooit samen mogen? */
  forbidden(ids: string[]): boolean;
  /** Ongeveer -6 tot 6; 0 als we niets weten. */
  score(ids: string[]): number;
}

const pairsOf = (ids: string[]) => ids.flatMap((a, i) => ids.slice(i + 1).map((b) => (a < b ? a + b : b + a)));

export function makeTaste(verdicts: Verdict[]): Taste {
  const never = verdicts.filter((v) => v.verdict === "never").map((v) => v.item_ids);
  const pairs = new Map<string, { sum: number; n: number }>();
  const exact = new Map<string, number>();
  for (const v of verdicts) {
    if (v.verdict === "never") continue;
    const value = v.verdict === "like" ? 1 : -1;
    exact.set([...v.item_ids].sort().join(), value);
    const list = pairsOf(v.item_ids);
    for (const p of list) {
      const old = pairs.get(p) ?? { sum: 0, n: 0 };
      // In een grote outfit weten we minder zeker aan welk paar het lag.
      pairs.set(p, { sum: old.sum + value / Math.sqrt(list.length), n: old.n + 1 });
    }
  }
  return {
    forbidden: (ids) => never.some((set) => set.every((id) => ids.includes(id))),
    score(ids) {
      let s = 0;
      for (const p of pairsOf(ids)) {
        const known = pairs.get(p);
        if (known) s += known.sum / (known.n + 0.5) * 3;
      }
      return Math.max(-6, Math.min(6, s + (exact.get([...ids].sort().join()) ?? 0) * 2));
    },
  };
}

/** Haalt oordelen op; favoriete outfits tellen als 'goed'. */
export async function loadTaste(supabase: SupabaseClient): Promise<Taste> {
  const [{ data: rows }, { data: favorites }] = await Promise.all([
    supabase.from("taste").select("item_ids, verdict").order("created_at", { ascending: false }).limit(500),
    supabase.from("outfits").select("outfit_items ( item_id )").eq("is_favorite", true).limit(100),
  ]);
  const verdicts = (rows ?? []) as Verdict[];
  const seen = new Set(verdicts.map((v) => [...v.item_ids].sort().join()));
  for (const f of (favorites ?? []) as { outfit_items: { item_id: string }[] }[]) {
    const ids = f.outfit_items.map((l) => l.item_id);
    if (ids.length > 1 && !seen.has([...ids].sort().join())) verdicts.push({ item_ids: ids, verdict: "like" });
  }
  return makeTaste(verdicts);
}
