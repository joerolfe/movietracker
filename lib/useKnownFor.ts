"use client";

import { useEffect, useState } from "react";

const BATCH = 10; // matches the API route's limit
type Titles = Record<number, string[]>;
const cache: Titles = {};

/**
 * The titles each actor is best known for. Fills in batch by batch, in list order, and is kept
 * for the rest of the page load. Actors that can't be looked up are simply missing.
 */
export function useKnownFor(ids: number[]): Titles {
  const [titles, setTitles] = useState<Titles>(cache);
  const wanted = ids.join(",");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const queue = wanted.split(",").filter(Boolean).map(Number).filter((id) => !cache[id]);
      while (queue.length && !cancelled) {
        try {
          const res = await fetch(`/api/known-for?ids=${queue.splice(0, BATCH).join(",")}`);
          if (res.ok) Object.assign(cache, await res.json());
        } catch {
          // offline; it's an extra, so the list just goes without
        }
        if (!cancelled) setTitles({ ...cache });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  return titles;
}
