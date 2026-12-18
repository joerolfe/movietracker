"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getDetails } from "./details";
import type { CastMember, MediaType } from "./types";

type CastMap = Record<string, CastMember[]>;
type Saved = Record<string, { at: number; cast: CastMember[] }>;

const WORKERS = 4; // keep well under TMDB's rate limit on a large library
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const storageKey = (type: MediaType) => `reel:cast:${type}`;

function readSaved(type: MediaType): Saved {
  try {
    return JSON.parse(localStorage.getItem(storageKey(type)) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

/**
 * Cast of every rated title of one type, for the actor filter. Looked up from TMDB and cached
 * on this device rather than synced, so titles rated before this feature work too.
 */
export function useLibraryCast(type: MediaType, items: { key: string; id: number }[], enabled: boolean) {
  const [castOf, setCastOf] = useState<CastMap>({});
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Depend on which titles there are, not on array identity.
  const ids = useMemo(() => items.map((i) => i.id).sort((a, b) => a - b).join(","), [items]);

  useEffect(() => {
    if (!enabled || !ids) return;
    let cancelled = false;

    (async () => {
      const saved = readSaved(type);
      const wanted = ids.split(",").map((id) => ({ id: Number(id), key: `${type}-${id}` }));
      const found: Saved = {};
      for (const { key } of wanted) if (saved[key]?.at > Date.now() - MAX_AGE) found[key] = saved[key];
      const publish = () => setCastOf(Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v.cast])));
      const queue = wanted.filter((w) => !found[w.key]);
      publish();
      setBusy(queue.length > 0);

      await Promise.all(
        Array.from({ length: WORKERS }, async () => {
          for (let next = queue.shift(); next && !cancelled; next = queue.shift()) {
            try {
              const { cast } = await getDetails(type, next.id);
              found[next.key] = { at: Date.now(), cast };
            } catch {
              // counted as failed below; the filter offers a retry
            }
          }
        }),
      );
      try {
        // Only current titles are written, so removed ones drop out of the cache.
        if (!cancelled) localStorage.setItem(storageKey(type), JSON.stringify(found));
      } catch {
        // storage full or unavailable; it's only a cache
      }
      if (cancelled) return;
      publish();
      setBusy(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [type, ids, enabled, attempt]);

  const missing = items.filter((i) => !castOf[i.key]).length;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { castOf, pending: busy, failed: busy ? 0 : missing, retry };
}
