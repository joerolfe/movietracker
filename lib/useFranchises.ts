"use client";

import { useEffect, useMemo, useState } from "react";
import { FILM_LISTS, HIDDEN_COLLECTIONS } from "./franchises";
import { entryKey, type Entry, type Franchise, type SearchResult } from "./types";
import type { Library } from "./useLibrary";
import { removedKey } from "./useRemoved";

const cache = new Map<string, Promise<Franchise>>();

function load(query: string): Promise<Franchise> {
  let hit = cache.get(query);
  if (!hit) {
    hit = fetch(`/api/franchise?${query}`).then(async (res) => {
      if (!res.ok) throw new Error("Could not load franchise");
      return (await res.json()) as Franchise;
    });
    hit.catch(() => cache.delete(query));
    cache.set(query, hit);
  }
  return hit;
}

export interface FranchiseProgress extends Franchise {
  id: string;
  seen: number; // films rated
  seenSeries: number;
  removed: SearchResult[]; // taken out by the user, so not in films or series
  featured: boolean;
}

/**
 * Progress through the featured lists in lib/franchises.ts (always, in that order), then any
 * other series with a rated film or series: the remaining lists, and TMDB's own collections for films
 * no list covers.
 */
export function useFranchises(films: Entry[], series: Entry[], library: Library, removed: Set<string>, enabled: boolean) {
  const [loaded, setLoaded] = useState<Record<string, Franchise>>({});
  const [state, setState] = useState<"loading" | "done" | "partial">("loading");
  const [attempt, setAttempt] = useState(0);

  // Plain string of what to load, so saving a rating doesn't restart everything.
  const wanted = useMemo(() => {
    const groups = new Set([...films, ...series].flatMap((f) => f.groups ?? []).map((g) => g.toLowerCase()));
    return JSON.stringify({
      lists: FILM_LISTS.filter((l) => l.featured || (l.group && groups.has(l.group.toLowerCase()))).map((l) => l.id),
      collections: films.map((f) => [f.id, library.infoOf[f.key]?.collection?.id]).filter(([, c]) => c && !HIDDEN_COLLECTIONS.includes(Number(c))),
    });
  }, [films, series, library.infoOf]);

  useEffect(() => {
    if (!enabled || library.pending) return;
    let cancelled = false;
    (async () => {
      const { lists, collections } = JSON.parse(wanted) as { lists: string[]; collections: [number, number][] };
      const found: Record<string, Franchise> = {};
      let failed = false;
      const run = async (queries: string[]) => {
        const queue = [...queries];
        await Promise.all(
          Array.from({ length: 4 }, async () => {
            for (let q = queue.shift(); q && !cancelled; q = queue.shift()) {
              try {
                found[q] = await load(q);
              } catch {
                failed = true;
              }
            }
          }),
        );
      };
      setState("loading");
      await run(lists.map((id) => `list=${id}`));
      const covered = new Set(Object.values(found).flatMap((f) => f.films.map((t) => t.id)));
      await run([...new Set(collections.filter(([film]) => !covered.has(film)).map(([, c]) => `collection=${c}`))]);
      if (cancelled) return;
      setLoaded(found);
      setState(failed ? "partial" : "done");
    })();
    return () => {
      cancelled = true;
    };
  }, [wanted, enabled, library.pending, attempt]);

  const franchises = useMemo(() => {
    const rated = new Set(films.map((f) => f.id));
    const ratedSeries = new Set(series.map((s) => s.id));
    const order = new Map(FILM_LISTS.filter((l) => l.featured).map((l, i) => [`list=${l.id}`, i]));
    const rank = (id: string) => order.get(id) ?? order.size;
    return Object.entries(loaded)
      // Decided before removals, so a franchise doesn't vanish while you're editing it.
      .filter(
        ([id, f]) =>
          order.has(id) ||
          (f.films.length + f.series.length > 1 && (f.films.some((t) => rated.has(t.id)) || f.series.some((t) => ratedSeries.has(t.id)))),
      )
      .map(([id, f]): FranchiseProgress => {
        const isRemoved = (t: SearchResult) => removed.has(removedKey(id, entryKey(t.type, t.id)));
        const keptFilms = f.films.filter((t) => !isRemoved(t));
        const keptSeries = f.series.filter((t) => !isRemoved(t));
        return {
          name: f.name,
          films: keptFilms,
          series: keptSeries,
          removed: [...f.films, ...f.series].filter(isRemoved),
          id,
          seen: keptFilms.filter((t) => rated.has(t.id)).length,
          seenSeries: keptSeries.filter((t) => ratedSeries.has(t.id)).length,
          featured: order.has(id),
        };
      })
      .sort((a, b) => rank(a.id) - rank(b.id) || b.seen + b.seenSeries - a.seen - a.seenSeries || a.films.length - b.films.length || a.name.localeCompare(b.name));
  }, [loaded, films, series, removed]);

  return { franchises, state, retry: () => setAttempt((n) => n + 1) };
}
