"use client";

import { useEffect, useMemo, useState } from "react";
import { FILM_LISTS, HIDDEN_COLLECTIONS } from "./franchises";
import { entryKey, type Entry, type Franchise, type SearchResult, type WatchItem } from "./types";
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
  waiting: boolean; // has a film on the watchlist
}

/**
 * Progress through the featured lists in lib/franchises.ts (always, in that order), then any other
 * franchise with a title you've rated or a film on your watchlist: the remaining lists, and TMDB's
 * own collections for films no list covers.
 */
export function useFranchises({
  films,
  series,
  library,
  watchFilms,
  watchLibrary,
  removed,
  enabled,
}: {
  films: Entry[];
  series: Entry[];
  library: Library;
  watchFilms: WatchItem[];
  watchLibrary: Library;
  removed: Set<string>;
  enabled: boolean;
}) {
  const [loaded, setLoaded] = useState<Record<string, Franchise>>({}); // everything fetched so far
  const [current, setCurrent] = useState<string[]>([]); // the ones that apply now
  const [state, setState] = useState<"loading" | "done" | "partial">("loading");
  const [attempt, setAttempt] = useState(0);

  // What the watchlist points to, including films that aren't out yet and so aren't in any list.
  const waitingIds = useMemo(() => {
    const ids = new Set<string>();
    for (const f of watchFilms) {
      const info = watchLibrary.infoOf[f.key];
      if (info?.collection) ids.add(`collection=${info.collection.id}`);
      for (const l of FILM_LISTS) if (l.group && info?.groups?.includes(l.group)) ids.add(`list=${l.id}`);
    }
    return ids;
  }, [watchFilms, watchLibrary.infoOf]);

  // Plain string of what to load, so saving a rating doesn't restart everything.
  const wanted = useMemo(() => {
    const groups = new Set([...films, ...series].flatMap((f) => f.groups ?? []).map((g) => g.toLowerCase()));
    const collectionOf = (lib: Library, f: { id: number; key: string }) => [f.id, lib.infoOf[f.key]?.collection?.id];
    return JSON.stringify({
      lists: FILM_LISTS.filter(
        (l) => l.featured || waitingIds.has(`list=${l.id}`) || (l.group && groups.has(l.group.toLowerCase())),
      ).map((l) => l.id),
      collections: [...films.map((f) => collectionOf(library, f)), ...watchFilms.map((f) => collectionOf(watchLibrary, f))].filter(
        ([, c]) => c && !HIDDEN_COLLECTIONS.includes(c),
      ),
    });
  }, [films, series, library, watchFilms, watchLibrary, waitingIds]);

  const pending = library.pending || watchLibrary.pending;
  useEffect(() => {
    if (!enabled || pending) return;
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
      setLoaded((prev) => ({ ...prev, ...found }));
      // A collection wholly inside a list (The Avengers in the MCU) would only repeat it.
      setCurrent(Object.keys(found).filter((id) => id.startsWith("list=") || !found[id].films.every((t) => covered.has(t.id))));
      setState(failed ? "partial" : "done");
    })();
    return () => {
      cancelled = true;
    };
  }, [wanted, enabled, pending, attempt]);

  // Everything loaded, so an open franchise page survives its last title being unrated or unlisted.
  const all = useMemo(() => {
    const rated = new Set([...films, ...series].map((e) => e.key));
    const listed = new Set(watchFilms.map((f) => f.key));
    const keyOf = (t: SearchResult) => entryKey(t.type, t.id);
    const featured = new Set(FILM_LISTS.filter((l) => l.featured).map((l) => `list=${l.id}`));
    return Object.entries(loaded).map(([id, f]): FranchiseProgress & { started: boolean } => {
      const isRemoved = (t: SearchResult) => removed.has(removedKey(id, keyOf(t)));
      const keptFilms = f.films.filter((t) => !isRemoved(t));
      const keptSeries = f.series.filter((t) => !isRemoved(t));
      const titles = [...f.films, ...f.series];
      return {
        id,
        name: f.name,
        films: keptFilms,
        series: keptSeries,
        removed: titles.filter(isRemoved),
        seen: keptFilms.filter((t) => rated.has(keyOf(t))).length,
        seenSeries: keptSeries.filter((t) => rated.has(keyOf(t))).length,
        featured: featured.has(id),
        // These two ignore removals, so a franchise doesn't vanish while you're editing it.
        waiting: waitingIds.has(id) || f.films.some((t) => listed.has(keyOf(t))),
        started: titles.some((t) => rated.has(keyOf(t))),
      };
    });
  }, [loaded, films, series, watchFilms, waitingIds, removed]);

  const franchises = useMemo(() => {
    const order = new Map(FILM_LISTS.filter((l) => l.featured).map((l, i) => [`list=${l.id}`, i]));
    const rank = (id: string) => order.get(id) ?? order.size;
    const size = (f: FranchiseProgress) => f.films.length + f.series.length + f.removed.length;
    return all
      .filter((f) => current.includes(f.id) && (f.featured || (size(f) > 1 && (f.started || f.waiting))))
      .sort(
        (a, b) =>
          rank(a.id) - rank(b.id) ||
          b.seen + b.seenSeries - a.seen - a.seenSeries ||
          a.films.length - b.films.length ||
          a.name.localeCompare(b.name),
      );
  }, [all, current]);

  return { franchises, find: (id: string) => all.find((f) => f.id === id), state, retry: () => setAttempt((n) => n + 1) };
}
