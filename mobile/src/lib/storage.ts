import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { supabase } from "./supabase";

export type Bucket = "wardrobe" | "photos";

// Op een telefoon onthoudt de app foto's op hun pad (cacheKey). Een browser onthoudt ze op hun adres, dus daar
// moet het adres hetzelfde blijven: anders haalt hij je hele kast bij elke start opnieuw op.
const BROWSER = Platform.OS === "web";
const TTL_SECONDS = BROWSER ? 30 * 24 * 60 * 60 : 60 * 60;
const REFRESH_AFTER_MS = TTL_SECONDS * 1000 * 0.8;
const STORE = "closeth.adressen";

interface Entry {
  url: string;
  createdAt: number;
}

const cache = new Map<string, Entry>(remembered());
const inflight = new Map<string, Promise<void>>();

const key = (bucket: Bucket, path: string) => `${bucket}/${path}`;

function remembered(): [string, Entry][] {
  if (!BROWSER || typeof localStorage === "undefined") return [];
  try {
    const all = JSON.parse(localStorage.getItem(STORE) ?? "[]") as [string, Entry][];
    return all.filter(([, e]) => Date.now() - e.createdAt < REFRESH_AFTER_MS);
  } catch {
    return [];
  }
}

function remember() {
  if (!BROWSER) return;
  try {
    localStorage.setItem(STORE, JSON.stringify([...cache]));
  } catch {
    // Opslag vol of uit: dan maar alleen voor nu.
  }
}

/** Bij uitloggen: de adressen van je foto's horen niet achter te blijven. */
supabase.auth.onAuthStateChange((event) => {
  if (event !== "SIGNED_OUT") return;
  cache.clear();
  remember();
});

function fresh(bucket: Bucket, path: string): string | undefined {
  const entry = cache.get(key(bucket, path));
  if (entry && Date.now() - entry.createdAt < REFRESH_AFTER_MS) return entry.url;
  return undefined;
}

/** Vraagt in één batch signed URL's op voor alle paden die nog niet (vers) in de cache staan. */
async function sign(bucket: Bucket, paths: string[]): Promise<void> {
  const missing = [...new Set(paths)].filter((p) => !fresh(bucket, p) && !inflight.has(key(bucket, p)));
  if (missing.length === 0) {
    await Promise.all(paths.map((p) => inflight.get(key(bucket, p))).filter(Boolean));
    return;
  }
  const job = (async () => {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(missing, TTL_SECONDS);
    if (error) throw error;
    const now = Date.now();
    for (const row of data ?? []) {
      if (row.path && row.signedUrl) cache.set(key(bucket, row.path), { url: row.signedUrl, createdAt: now });
    }
    remember();
  })();
  missing.forEach((p) => inflight.set(key(bucket, p), job));
  try {
    await job;
  } finally {
    missing.forEach((p) => inflight.delete(key(bucket, p)));
  }
}

export async function getSignedUrl(bucket: Bucket, path: string): Promise<string | undefined> {
  await sign(bucket, [path]);
  return fresh(bucket, path);
}

/** Signed URL's voor een lijst paden, als map pad -> url. */
export function useSignedUrls(bucket: Bucket, paths: (string | null | undefined)[]): Record<string, string> {
  const list = paths.filter((p): p is string => Boolean(p));
  const signature = list.join("|");
  // Teller om te her-renderen zodra nieuwe URL's in de (module-)cache staan.
  const [, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const current = signature ? signature.split("|") : [];
    if (current.length === 0) return;
    sign(bucket, current)
      .then(() => {
        if (!cancelled) setVersion((v) => v + 1);
      })
      .catch((err) => console.warn("signed urls", err));
    return () => {
      cancelled = true;
    };
  }, [bucket, signature]);

  return collect(bucket, list);
}

export function useSignedUrl(bucket: Bucket, path: string | null | undefined): string | undefined {
  return useSignedUrls(bucket, [path])[path ?? ""];
}

function collect(bucket: Bucket, paths: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of paths) {
    const entry = cache.get(key(bucket, p));
    if (entry) out[p] = entry.url;
  }
  return out;
}

export function forgetSignedUrl(bucket: Bucket, path: string) {
  cache.delete(key(bucket, path));
  remember();
}
