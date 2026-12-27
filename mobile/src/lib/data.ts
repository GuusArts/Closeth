import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { OUTFIT_SELECT } from "./api";
import { useWardrobeChanges } from "./changes";
import { type Kept, keep, kept, keptText } from "./keep";
import { supabase } from "./supabase";
import type { ClothingItem, Outfit, Plan, Profile, Taste, TryOnResult, Wear } from "./types";

interface QueryState<T> {
  data: T;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

interface Before<T> {
  /** Onder deze naam bewaren voor de volgende keer. */
  name?: Kept;
  /** Wat we er al van weten, om meteen te laten zien. */
  seed?: () => T | undefined;
}
const filled = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined);

/** Laadt data bij focus van het scherm (bv. terugkomen na toevoegen). Tot die er is, staat er wat we al wisten. */
function useFocusQuery<T>(initial: T, fetcher: () => Promise<T>, key = "", { name, seed }: Before<T> = {}): QueryState<T> {
  const [data, setData] = useState<T>(() => (name ? kept<T>(name) : seed?.()) ?? initial);
  const [loading, setLoading] = useState(() => !filled(data));
  const [error, setError] = useState<string | null>(null);
  const fetcherRef = useRef(fetcher);
  /** Wat er staat, als tekst: komt er hetzelfde terug, dan hoeft er niets opnieuw getekend te worden. */
  const shown = useRef(name && keptText(name));
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const reload = useCallback(async () => {
    try {
      setError(null);
      const next = await fetcherRef.current(), text = JSON.stringify(next);
      if (name) keep(name, next, text);
      if (text === shown.current) return;
      shown.current = text;
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Laden mislukt");
    } finally {
      setLoading(false);
    }
    // key verandert als de query andere parameters krijgt (bv. een ander id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { data, loading, error, reload };
}

/** Als useFocusQuery, maar ververst ook als er op de achtergrond iets klaar is. */
function useWardrobeQuery<T>(initial: T, fetcher: () => Promise<T>, key = "", before?: Before<T>): QueryState<T> {
  const query = useFocusQuery(initial, fetcher, key, before);
  useWardrobeChanges(query.reload);
  return query;
}

/** Kledingstukken die je bezit (zonder winkelsuggesties). */
export function useItems() {
  return useWardrobeQuery<ClothingItem[]>([], async () => {
    const { data, error } = await supabase
      .from("clothing_items")
      .select("*")
      .eq("owned", true)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as ClothingItem[];
  }, "", { name: "items" });
}

/** Online winkelsuggesties (owned = false). */
export function useShopItems() {
  return useWardrobeQuery<ClothingItem[]>([], async () => {
    const { data, error } = await supabase
      .from("clothing_items")
      .select("*")
      .eq("owned", false)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as ClothingItem[];
  }, "", { name: "winkel" });
}

export function useItem(id: string) {
  return useWardrobeQuery<ClothingItem | null>(
    null,
    async () => {
      if (!id) return null;
      const { data, error } = await supabase.from("clothing_items").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as ClothingItem | null;
    },
    id,
    { seed: () => (["items", "winkel"] as const).flatMap((n) => kept<ClothingItem[]>(n) ?? []).find((i) => i.id === id) },
  );
}

export function useOutfits() {
  return useFocusQuery<Outfit[]>([], async () => {
    const { data, error } = await supabase
      .from("outfits")
      .select(OUTFIT_SELECT)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as unknown as Outfit[];
  }, "", { name: "outfits" });
}

/** De bewaarde outfits waar dit stuk in zit. */
export function useOutfitsWith(itemId: string) {
  return useFocusQuery<Outfit[]>(
    [],
    async () => {
      const { data: links, error } = await supabase.from("outfit_items").select("outfit_id").eq("item_id", itemId);
      if (error) throw error;
      const ids = (links ?? []).map((l) => l.outfit_id as string);
      if (!ids.length) return [];
      const { data, error: failed } = await supabase.from("outfits").select(OUTFIT_SELECT).in("id", ids).order("created_at", { ascending: false }).limit(12);
      if (failed) throw failed;
      return (data ?? []) as unknown as Outfit[];
    },
    itemId,
  );
}

export function useOutfit(id: string) {
  return useFocusQuery<Outfit | null>(
    null,
    async () => {
      const { data, error } = await supabase.from("outfits").select(OUTFIT_SELECT).eq("id", id).maybeSingle();
      if (error) throw error;
      return data as unknown as Outfit | null;
    },
    id,
    { seed: () => kept<Outfit[]>("outfits")?.find((o) => o.id === id) },
  );
}

/** Wat je sinds die dag droeg, nieuwste eerst. */
export function useWears(since: string) {
  return useFocusQuery<Wear[]>(
    [],
    async () => {
      const { data, error } = await supabase
        .from("wears")
        .select("worn_on, item_id, outfit_id")
        .gte("worn_on", since)
        .order("worn_on", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Wear[];
    },
    since,
  );
}

/** Wat er klaarligt vanaf deze dag, eerste dag bovenaan. */
export function usePlans(from: string) {
  return useFocusQuery<Plan[]>(
    [],
    async () => {
      const { data, error } = await supabase.from("plans").select("day, item_ids, occasion").gte("day", from).order("day");
      if (error) throw error;
      return (data ?? []) as Plan[];
    },
    from,
  );
}

/** Al je oordelen over combinaties. */
export function useTaste() {
  return useFocusQuery<Taste[]>([], async () => {
    const { data, error } = await supabase.from("taste").select("item_ids, verdict").order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as Taste[];
  });
}

export function useProfile() {
  return useFocusQuery<Profile | null>(null, async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const { data, error } = await supabase
      .from("profiles")
      .select("id, display_name, default_photo_path, daily_tryon_limit")
      .eq("id", auth.user.id)
      .maybeSingle();
    if (error) throw error;
    return data as Profile | null;
  }, "", { name: "profiel" });
}

export function useTryOns() {
  return useFocusQuery<TryOnResult[]>([], async () => {
    const { data, error } = await supabase
      .from("tryon_results")
      .select("id, outfit_id, photo_path, result_path, status, error, created_at")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw error;
    return (data ?? []) as TryOnResult[];
  });
}

export async function tryOnsUsedToday(): Promise<number> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("kind", "tryon")
    .gte("created_at", since);
  return count ?? 0;
}
