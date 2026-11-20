import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export type Bucket = "wardrobe" | "photos";

const TTL_SECONDS = 60 * 60; // signed URL geldig 1 uur
const REFRESH_AFTER_MS = 50 * 60 * 1000; // na 50 min opnieuw ondertekenen

interface Entry {
  url: string;
  createdAt: number;
}

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<void>>();

const key = (bucket: Bucket, path: string) => `${bucket}/${path}`;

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
  const [urls, setUrls] = useState<Record<string, string>>(() => collect(bucket, list));

  useEffect(() => {
    let cancelled = false;
    const current = signature ? signature.split("|") : [];
    setUrls(collect(bucket, current));
    if (current.length === 0) return;
    sign(bucket, current)
      .then(() => {
        if (!cancelled) setUrls(collect(bucket, current));
      })
      .catch((err) => console.warn("signed urls", err));
    return () => {
      cancelled = true;
    };
  }, [bucket, signature]);

  return urls;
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
}
