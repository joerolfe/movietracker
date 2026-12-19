"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FILM_LISTS, franchiseHome, HIDDEN_COLLECTIONS } from "./franchises";
import { entryKey, type Entry, type Franchise, type SearchResult, type WatchItem } from "./types";
import type { Library, TitleFile } from "./useLibrary";
import { removedKey, type FranchiseEdits } from "./useFranchiseEdits";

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

const keyOf = (t: SearchResult) => entryKey(t.type, t.id);

/** Short enough for a poster: "DC (live action since 2005)" -> "DC". */
const shortName = (name: string) => name.replace(/ (\(.*\)|films)$/, "");

export interface FranchiseProgress extends Omit<Franchise, "sections"> {
  sections: { name: string; films: SearchResult[] }[]; // empty unless the films split into at least two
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
 * own collections for films no list covers. The user's own additions and removals are applied on top.
 */
export function useFranchises({
  films,
  series,
  library,
  watchItems,
  watchLibrary,
  edits,
  enabled,
}: {
  films: Entry[];
  series: Entry[];
  library: Library;
  watchItems: WatchItem[];
  watchLibrary: Library;
  edits: FranchiseEdits;
  enabled: boolean;
}) {
  const [loaded, setLoaded] = useState<Record<string, Franchise>>({}); // everything fetched so far
  const [current, setCurrent] = useState<string[]>([]); // the ones that apply now
  const [state, setState] = useState<"loading" | "done" | "partial">("loading");
  const [attempt, setAttempt] = useState(0);

  const watchFilms = useMemo(() => watchItems.filter((i) => i.type === "movie"), [watchItems]);

  // What the watchlist points to, including films that aren't out yet and so aren't in any list.
  const waitingIds = useMemo(() => {
    const ids = new Set<string>();
    for (const f of watchFilms) {
      const info = watchLibrary.infoOf[f.key];
      if (info?.collection) ids.add(franchiseHome(`collection=${info.collection.id}`));
      for (const l of FILM_LISTS) if (l.group && info?.groups?.includes(l.group)) ids.add(`list=${l.id}`);
    }
    return ids;
  }, [watchFilms, watchLibrary.infoOf]);

  // Plain string of what to load, so saving a rating doesn't restart everything.
  const wanted = useMemo(() => {
    const collectionOf = (lib: Library, f: { id: number; key: string }) => [f.id, lib.infoOf[f.key]?.collection?.id];
    return JSON.stringify({
      edited: Object.keys(edits.added).sort(),
      collections: [...films.map((f) => collectionOf(library, f)), ...watchFilms.map((f) => collectionOf(watchLibrary, f))].filter(
        ([, c]) => c && !HIDDEN_COLLECTIONS.includes(c),
      ),
    });
  }, [films, library, watchFilms, watchLibrary, edits.added]);

  const pending = library.pending || watchLibrary.pending;
  useEffect(() => {
    if (!enabled || pending) return;
    let cancelled = false;
    (async () => {
      const { edited, collections } = JSON.parse(wanted) as { edited: string[]; collections: [number, number][] };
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
      await run(FILM_LISTS.map((l) => `list=${l.id}`));
      const covered = new Set(Object.values(found).flatMap((f) => f.films.map((t) => t.id)));
      const others = collections.filter(([film]) => !covered.has(film)).map(([, c]) => `collection=${c}`);
      await run([...new Set([...others, ...edited.filter((id) => id.startsWith("collection="))])]);
      if (cancelled) return;
      setLoaded((prev) => ({ ...prev, ...found }));
      // A collection wholly inside a list (The Avengers in the MCU) would only repeat it.
      setCurrent(
        Object.keys(found).filter(
          (id) => id.startsWith("list=") || edited.includes(id) || !found[id].films.every((t) => covered.has(t.id)),
        ),
      );
      setState(failed ? "partial" : "done");
    })();
    return () => {
      cancelled = true;
    };
  }, [wanted, enabled, pending, attempt]);

  // Everything loaded, so an open franchise page survives its last title being unrated or unlisted.
  const all = useMemo(() => {
    const rated = new Set([...films, ...series].map((e) => e.key));
    const listed = new Set(watchItems.map((f) => f.key));
    const featured = new Set(FILM_LISTS.filter((l) => l.featured).map((l) => `list=${l.id}`));
    return Object.entries(loaded).map(([id, f]): FranchiseProgress & { started: boolean } => {
      const builtIn = [...f.films, ...f.series];
      const known = new Set(builtIn.map(keyOf));
      const added = (edits.added[id] ?? []).filter((t) => !known.has(keyOf(t)));
      const isRemoved = (t: SearchResult) => edits.removed.has(removedKey(id, keyOf(t)));
      const kept = [...builtIn.filter((t) => !isRemoved(t)), ...added];
      // Lists arrive in release order; this slots additions in by year and leaves the rest as they were.
      const ofType = (type: "movie" | "tv") => kept.filter((t) => t.type === type).sort((a, b) => Number(a.year || 9999) - Number(b.year || 9999));
      const keptFilms = ofType("movie");
      const keptSeries = ofType("tv");
      // Films you added count as "other" unless they belong to a section anyway.
      const named = f.sections.length ? f.sections : [{ name: "Main films", films: f.films.map((t) => t.id) }];
      const inNamed = new Set(named.flatMap((s) => s.films));
      const sections = [
        ...named.map((s) => ({ name: s.name, films: keptFilms.filter((t) => s.films.includes(t.id)) })),
        { name: "Other films", films: keptFilms.filter((t) => !inNamed.has(t.id)) },
      ].filter((s) => s.films.length > 0);
      return {
        id,
        name: f.name,
        art: f.art,
        upcoming: f.upcoming,
        sections: sections.length > 1 ? sections : [],
        films: keptFilms,
        series: keptSeries,
        removed: builtIn.filter(isRemoved),
        seen: keptFilms.filter((t) => rated.has(keyOf(t))).length,
        seenSeries: keptSeries.filter((t) => rated.has(keyOf(t))).length,
        featured: featured.has(id),
        // These two ignore removals, so a franchise doesn't vanish while you're editing it.
        waiting: waitingIds.has(id) || [...f.films, ...added].some((t) => listed.has(keyOf(t))),
        started: [...builtIn, ...added].some((t) => rated.has(keyOf(t))),
      };
    });
  }, [loaded, films, series, watchItems, waitingIds, edits]);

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

  /** Everything a title can be added to: what Insights shows, plus the lists you haven't started. */
  const options = useMemo(() => {
    const shown = new Set(franchises.map((f) => f.id));
    return [...franchises, ...all.filter((f) => f.id.startsWith("list=") && !shown.has(f.id))].map((f) => ({
      ...f,
      name: shortName(f.name),
    }));
  }, [all, franchises]);

  // For each title, its franchises with the best fit first: lists before TMDB collections, director
  // lists last, and smaller before bigger (Homecoming is Spider-Man before MCU). Your additions win.
  const members = useMemo(() => {
    const directors = new Set(FILM_LISTS.filter((l) => l.director).map((l) => `list=${l.id}`));
    const rank = (f: FranchiseProgress) => (directors.has(f.id) ? 2 : f.id.startsWith("list=") ? 0 : 1);
    const size = (f: FranchiseProgress) => f.films.length + f.series.length;
    const byTitle = new Map<string, string[]>();
    const taken = new Set<string>(); // removed from a franchise it would otherwise be in
    for (const f of [...options].sort((a, b) => rank(a) - rank(b) || size(a) - size(b))) {
      for (const t of f.removed) taken.add(keyOf(t));
      const added = new Set((edits.added[f.id] ?? []).map(keyOf));
      for (const t of [...f.films, ...f.series]) {
        const ids = byTitle.get(keyOf(t)) ?? [];
        byTitle.set(keyOf(t), added.has(keyOf(t)) ? [f.id, ...ids] : [...ids, f.id]);
      }
    }
    return { byTitle, taken };
  }, [options, edits]);

  /** Ids of a title's franchises, best fit first. Titles in no list (not out yet, or animated series) go by their details. */
  const franchisesOf = useCallback(
    (key: string, info: TitleFile | undefined): string[] => {
      const known = members.byTitle.get(key);
      if (known) return known;
      if (!info || members.taken.has(key)) return [];
      const { collection, groups } = info;
      const list =
        FILM_LISTS.find((l) => collection && l.collections?.includes(collection.id)) ??
        FILM_LISTS.find((l) => groups.includes(l.group ?? l.name));
      let id = list && `list=${list.id}`;
      if (!id && collection && !HIDDEN_COLLECTIONS.includes(collection.id)) {
        const own = `collection=${collection.id}`;
        const parts = loaded[own]?.films ?? [];
        // Its collection, or the list that holds all of that collection (a new Avengers film is MCU).
        id = options.some((o) => o.id === own)
          ? own
          : options.find((o) => parts.length && parts.every((t) => loaded[o.id]?.films.some((x) => x.id === t.id)))?.id;
      }
      return id && options.some((o) => o.id === id) && !edits.removed.has(removedKey(id, key)) ? [id] : [];
    },
    [members, options, loaded, edits.removed],
  );

  const nameFor = useCallback(
    (key: string, info: TitleFile | undefined) => {
      const best = franchisesOf(key, info).find((id) => !edits.hidden.has(id));
      return options.find((o) => o.id === best)?.name;
    },
    [franchisesOf, options, edits.hidden],
  );

  /** Whether a title is in any franchise, even one the user took away. Undefined until that's known. */
  const inSeries = useCallback(
    (key: string, info: TitleFile | undefined): boolean | undefined =>
      options.length === 0 || !info ? undefined : franchisesOf(key, info).length > 0,
    [franchisesOf, options],
  );

  /** Whether a franchise has a title without the user adding it. */
  const isBuiltIn = useCallback(
    (id: string, key: string) => [...(loaded[id]?.films ?? []), ...(loaded[id]?.series ?? [])].some((t) => keyOf(t) === key),
    [loaded],
  );

  const { hidden } = edits;
  return {
    franchises: useMemo(() => franchises.filter((f) => !hidden.has(f.id)), [franchises, hidden]),
    /** Franchises the user took away. */
    hidden: useMemo(() => all.filter((f) => hidden.has(f.id)).sort((a, b) => a.name.localeCompare(b.name)), [all, hidden]),
    options: useMemo(() => options.filter((f) => !hidden.has(f.id)), [options, hidden]),
    franchisesOf,
    nameFor,
    inSeries,
    isBuiltIn,
    find: (id: string) => all.find((f) => f.id === id),
    state,
    retry: () => setAttempt((n) => n + 1),
  };
}
