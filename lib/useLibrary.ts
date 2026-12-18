"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getDetails, type Details } from "./details";
import type { MediaType } from "./types";

/** The parts of a title's details that lists, filters and insights need for every title at once. */
export type TitleFile = Pick<Details, "cast" | "collection" | "groups" | "imdb" | "watch">;
type Saved = Record<string, TitleFile & { at: number }>;
export interface Library {
  infoOf: Record<string, TitleFile | undefined>;
  pending: boolean;
  failed: number;
  retry: () => void;
}

const WORKERS = 4; // keep well under TMDB's rate limit on a large library
const DAY = 24 * 60 * 60 * 1000;
const storageKey = (name: string) => `reel:details:${name}`;

function readSaved(name: string): Saved {
  try {
    return JSON.parse(localStorage.getItem(storageKey(name)) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

/**
 * Details for every title in a list. Looked up from TMDB and cached on this device rather than
 * synced, so titles saved before a feature existed work too.
 */
export function useLibrary(
  name: "movie" | "tv" | "watchlist",
  items: { key: string; type: MediaType; id: number }[],
  enabled: boolean,
): Library {
  const [infoOf, setInfoOf] = useState<Library["infoOf"]>({});
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Depend on which titles there are, not on array identity.
  const keys = useMemo(() => items.map((i) => i.key).sort().join(","), [items]);

  useEffect(() => {
    if (!enabled || !keys) return;
    let cancelled = false;

    (async () => {
      // Streaming availability changes often; the rest barely does.
      const maxAge = name === "watchlist" ? DAY : 14 * DAY;
      const saved = readSaved(name);
      const wanted = keys.split(",");
      const found: Saved = {};
      for (const key of wanted) {
        const hit = saved[key];
        // Entries saved before a field existed are fetched again.
        if (hit?.imdb !== undefined && hit.groups && hit.at > Date.now() - maxAge) found[key] = hit;
      }
      const queue = wanted.filter((key) => !found[key]);
      setInfoOf({ ...found });
      setBusy(queue.length > 0);

      await Promise.all(
        Array.from({ length: WORKERS }, async () => {
          for (let key = queue.shift(); key && !cancelled; key = queue.shift()) {
            try {
              const [type, id] = key.split("-");
              const { cast, collection, groups, imdb, watch } = await getDetails(type as MediaType, Number(id));
              // Keep what this list uses, so a big library stays small in storage.
              found[key] =
                name === "watchlist"
                  ? { at: Date.now(), cast: [], collection, groups, imdb, watch }
                  : { at: Date.now(), cast, collection, groups, imdb, watch: null };
            } catch {
              // counted as failed below; the caller offers a retry
            }
          }
        }),
      );
      if (cancelled) return;
      try {
        // Only current titles are written, so removed ones drop out of the cache.
        // A title whose IMDb score couldn't be checked isn't kept either, so it's retried next time.
        const complete = Object.entries(found).filter(([, f]) => f.imdb !== undefined);
        localStorage.setItem(storageKey(name), JSON.stringify(Object.fromEntries(complete)));
        // Earlier versions of this cache, which can hold IMDb scores out of 5.
        for (const old of ["cast", "titles", "info"]) localStorage.removeItem(`reel:${old}:${name}`);
      } catch {
        // storage full or unavailable; it's only a cache
      }
      setInfoOf({ ...found });
      setBusy(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [name, keys, enabled, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const missing = items.filter((i) => !infoOf[i.key]).length;
  return { infoOf, pending: busy, failed: busy ? 0 : missing, retry };
}
