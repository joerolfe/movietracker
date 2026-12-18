"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ActorFilter from "@/components/ActorFilter";
import ActorSheet from "@/components/ActorSheet";
import FranchiseSheet from "@/components/FranchiseSheet";
import InsightsPanel from "@/components/InsightsPanel";
import RateModal from "@/components/RateModal";
import Sheet from "@/components/Sheet";
import SyncSheet, { STATUS_DOT, STATUS_TEXT } from "@/components/SyncSheet";
import type { Shelf } from "@/components/TitleGrid";
import TitleInfo from "@/components/TitleInfo";
import Stars from "@/components/Stars";
import { getFacts } from "@/lib/details";
import { useFranchises } from "@/lib/useFranchises";
import { useLibrary, type Library, type TitleFile } from "@/lib/useLibrary";
import { useMyServices } from "@/lib/useMyServices";
import { useEntries } from "@/lib/useEntries";
import type { SyncStatus } from "@/lib/useSyncedList";
import { useFranchiseEdits } from "@/lib/useFranchiseEdits";
import { useWatchlist } from "@/lib/useWatchlist";
import { describeFacts, entryKey, formatDuration, normalizeGroups, outOfTen, type Entry, type MediaType, type CastMember, type SearchResult, type TitleFacts, type WatchItem } from "@/lib/types";

type Sort = "recent" | "highest" | "lowest" | "az";

const TABS: { type: MediaType; label: string }[] = [
  { type: "movie", label: "Films" },
  { type: "tv", label: "TV series" },
];

type TabId = MediaType | "watchlist" | "insights";

/** Sheets open on top of each other (title → actor → title); closing one returns to the last. */
type Layer =
  | { kind: "rate"; item: SearchResult }
  | { kind: "watch"; item: WatchItem }
  | { kind: "actor"; actor: Pick<CastMember, "id" | "name" | "photo"> }
  | { kind: "franchise"; id: string };

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

const TAB_ICONS: Record<TabId, ReactNode> = {
  movie: icon(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" />
    </>,
  ),
  tv: icon(
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M8 2l4 4 4-4" />
    </>,
  ),
  watchlist: icon(<path d="M6 3h12v18l-6-4-6 4z" />),
  insights: icon(<path d="M4 20h16M7 16v-5M12 16V5M17 16V9" />),
};

const SYNC_ORDER: SyncStatus[] = ["error", "offline", "syncing", "synced", "local"];
const worst = (...all: SyncStatus[]) => SYNC_ORDER.find((s) => all.includes(s)) ?? "local";

function toResult(e: Entry | WatchItem): SearchResult {
  return { id: e.id, type: e.type, title: e.title, year: e.year, poster: e.poster, overview: "" };
}

function toWatchItem(r: SearchResult): WatchItem {
  return { key: entryKey(r.type, r.id), id: r.id, type: r.type, title: r.title, year: r.year, poster: r.poster, addedAt: Date.now() };
}

function Badge({ rating, label }: { rating?: number; label?: string }) {
  return (
    <span
      className={`absolute right-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
        label ? "text-accent" : "text-star"
      }`}
    >
      {label ?? `★ ${rating?.toFixed(1)}`}
    </span>
  );
}

function Poster({ src, title }: { src: string | null; title: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={title} loading="lazy" className="h-full w-full object-cover" />
  ) : (
    <div className="flex h-full w-full items-center justify-center p-2 text-center text-xs text-muted">{title}</div>
  );
}

type HasMinutes = { key: string; type: MediaType; id: number; minutes?: number };

/** Items saved before durations existed have no stored minutes; look them up (cached per title). */
function useMinutesOf(items: HasMinutes[]) {
  const [resolved, setResolved] = useState<Record<string, number | null>>({});
  useEffect(() => {
    let cancelled = false;
    for (const i of items) {
      if (i.minutes || i.key in resolved) continue;
      getFacts(i.type, i.id).then((f) => {
        if (!cancelled) setResolved((prev) => ({ ...prev, [i.key]: f.minutes ?? null }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [items, resolved]);
  return (i: HasMinutes) => i.minutes ?? resolved[i.key];
}

function sumMinutes<T extends HasMinutes>(list: T[], minutesOf: (i: T) => number | null | undefined) {
  return {
    minutes: list.reduce((sum, i) => sum + (minutesOf(i) || 0), 0),
    pending: list.some((i) => minutesOf(i) === undefined),
  };
}

function watchTime(minutes: number, pending: boolean) {
  return pending ? "calculating…" : minutes > 0 ? formatDuration(minutes) : "—";
}

function useFacts(item: SearchResult | Entry | WatchItem): TitleFacts {
  const stored = "minutes" in item && item.minutes ? (item as TitleFacts) : null;
  const [fetched, setFetched] = useState<{ key: string; facts: TitleFacts } | null>(null);
  const key = entryKey(item.type, item.id);

  useEffect(() => {
    if (stored) return;
    let cancelled = false;
    getFacts(item.type, item.id).then((facts) => {
      if (!cancelled) setFetched({ key, facts });
    });
    return () => {
      cancelled = true;
    };
  }, [stored, key, item.type, item.id]);

  if (stored) return stored;
  return fetched?.key === key ? fetched.facts : {};
}

function Tile({
  item,
  rating,
  imdb,
  banner,
  label,
  onClick,
}: {
  item: SearchResult | Entry | WatchItem;
  rating?: number;
  imdb?: number | null;
  banner?: string;
  label?: string;
  onClick: () => void;
}) {
  const facts = useFacts(item);
  const meta = [item.year || "—", describeFacts(facts, true)].filter(Boolean).join(" · ");
  return (
    <button type="button" onClick={onClick} className="group min-w-0 text-left transition active:scale-[0.97]">
      <div className="relative aspect-[2/3] overflow-hidden rounded-md border border-line bg-panel transition group-hover:border-accent">
        <Poster src={item.poster} title={item.title} />
        {banner && (
          <p className="absolute inset-x-0 top-0 line-clamp-2 bg-accent px-1.5 pt-1 text-center text-xs leading-tight font-semibold text-black border-b-4 border-accent">{banner}</p>
        )}
        {rating !== undefined ? <Badge rating={rating} /> : label ? <Badge label={label} /> : null}
      </div>
      <p className="mt-1.5 truncate text-sm font-medium">{item.title}</p>
      <p className="truncate text-xs text-muted">{meta}</p>
      {imdb != null && (
        <p className="text-xs text-muted">
          IMDb <span className="font-semibold tabular-nums text-star">★ {imdb.toFixed(1)}</span>
        </p>
      )}
    </button>
  );
}

function useSearch(query: string, types: MediaType[]) {
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typesKey = types.join(",");

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the query is cleared
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const lists = await Promise.all(
          typesKey.split(",").map(async (type) => {
            const res = await fetch(`/api/search?type=${type}&q=${encodeURIComponent(q)}`, {
              signal: controller.signal,
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error ?? "Search failed");
            return data.results as SearchResult[];
          }),
        );
        setResults(lists.flat());
        setError(null);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setResults([]);
        setError((err as Error).message);
      }
      setLoading(false);
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, typesKey]);

  return { results, loading, error };
}

const GRID = "grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6";

function TabPanel({
  type,
  entries: allEntries,
  library,
  active,
  onOpen,
}: {
  type: MediaType;
  entries: Entry[];
  library: Library;
  active: boolean;
  onOpen: (item: SearchResult) => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [group, setGroup] = useState<string | null>(null);
  const [pickedActors, setPickedActors] = useState<CastMember[]>([]);
  const { results, loading, error } = useSearch(query, [type]);
  const label = type === "movie" ? "films" : "TV series";

  const byKey = useMemo(() => new Map(allEntries.map((e) => [e.key, e])), [allEntries]);

  const groups = useMemo(() => normalizeGroups(allEntries.flatMap((e) => e.groups ?? [])).sort((a, b) => a.localeCompare(b)), [allEntries]);
  // If the active group disappears (last entry removed/edited), fall back to All.
  const activeGroup = group && groups.some((g) => g.toLowerCase() === group.toLowerCase()) ? group : null;
  const { infoOf } = library;
  // Likewise drop actors who are no longer in any rated title.
  const actors = useMemo(
    () => pickedActors.filter((a) => allEntries.some((e) => infoOf[e.key]?.cast.some((c) => c.id === a.id))),
    [pickedActors, allEntries, infoOf],
  );
  const entries = useMemo(
    () =>
      allEntries.filter(
        (e) =>
          (!activeGroup || e.groups?.some((g) => g.toLowerCase() === activeGroup.toLowerCase())) &&
          actors.every((a) => infoOf[e.key]?.cast.some((c) => c.id === a.id)),
      ),
    [allEntries, activeGroup, actors, infoOf],
  );

  const sorted = useMemo(() => {
    const list = [...entries];
    switch (sort) {
      case "highest":
        return list.sort((a, b) => b.rating - a.rating || a.title.localeCompare(b.title));
      case "lowest":
        return list.sort((a, b) => a.rating - b.rating || a.title.localeCompare(b.title));
      case "az":
        return list.sort((a, b) => a.title.localeCompare(b.title));
      default:
        return list.sort((a, b) => b.watched.localeCompare(a.watched) || b.updatedAt - a.updatedAt);
    }
  }, [entries, sort]);

  const minutesOf = useMinutesOf(entries);
  const watched = sumMinutes(entries, minutesOf);
  const average = entries.length ? entries.reduce((s, e) => s + e.rating, 0) / entries.length : 0;
  const full = Math.round(average / 2); // five stars, two points each
  const starText = "★".repeat(full) + "☆".repeat(5 - full);

  return (
    <section hidden={!active} className="space-y-8">
      <div className="space-y-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${label} to rate…`}
          aria-label={`Search ${label}`}
          enterKeyHint="search"
          autoCorrect="off"
          className="w-full rounded-lg border border-line bg-panel px-4 py-3 text-base outline-none placeholder:text-muted focus:border-accent"
        />
        {error && (
          <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </p>
        )}
        {loading && <p className="text-sm text-muted">Searching…</p>}
        {!loading && !error && query.trim() && results.length === 0 && (
          <p className="text-sm text-muted">No results.</p>
        )}
        {results.length > 0 && (
          <div className={GRID}>
            {results.map((r) => {
              const existing = byKey.get(entryKey(r.type, r.id));
              return <Tile key={r.id} item={r} rating={existing?.rating} onClick={() => onOpen(r)} />;
            })}
          </div>
        )}
      </div>

      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <p className="text-sm text-muted">
            <span className="font-semibold text-[#e6edf3]">{entries.length}</span> rated
            {entries.length > 0 && (
              <>
                {" "}
                · average <span className="text-star">{starText}</span>{" "}
                <span className="font-semibold tabular-nums text-[#e6edf3]">{average.toFixed(2)}</span>
                {" "}
                · total watch time{" "}
                <span className="font-semibold tabular-nums text-[#e6edf3]">
                  {watchTime(watched.minutes, watched.pending)}
                </span>
              </>
            )}
          </p>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            aria-label="Sort"
            className="rounded-lg border border-line bg-panel px-3 py-1.5 text-base outline-none focus:border-accent sm:text-sm"
          >
            <option value="recent">Recently watched</option>
            <option value="highest">Highest rated</option>
            <option value="lowest">Lowest rated</option>
            <option value="az">A–Z</option>
          </select>
        </div>

        {groups.length > 0 && (
          <div
            className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
            aria-label="Filter by group"
          >
            {[null, ...groups].map((g) => (
              <button
                key={g ?? "__all"}
                type="button"
                onClick={() => setGroup(g)}
                aria-pressed={activeGroup === g}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${
                  activeGroup === g
                    ? "border-accent bg-accent text-black"
                    : "border-line bg-panel text-muted hover:border-accent hover:text-accent"
                }`}
              >
                {g ?? "All"}
              </button>
            ))}
          </div>
        )}

        {allEntries.length > 0 && (
          <ActorFilter
            casts={entries.map((e) => infoOf[e.key]?.cast ?? [])}
            selected={actors}
            onChange={setPickedActors}
            pending={library.pending}
            failed={library.failed}
            onRetry={library.retry}
          />
        )}

        {allEntries.length > 0 && entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-6 py-12 text-center">
            <p className="font-medium">No {label} match these filters</p>
            <button
              type="button"
              onClick={() => {
                setGroup(null);
                setPickedActors([]);
              }}
              className="mt-3 rounded-lg border border-line px-4 py-2.5 text-sm hover:border-accent hover:text-accent"
            >
              Clear filters
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-6 py-16 text-center">
            <Stars rating={0} size={28} />
            <p className="mt-4 font-medium">Nothing rated yet</p>
            <p className="mt-1 text-sm text-muted">Search for a title above to give your first rating.</p>
          </div>
        ) : (
          <div className={GRID}>
            {sorted.map((e) => (
              <Tile key={e.key} item={e} rating={e.rating} onClick={() => onOpen(toResult(e))} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** For matching what's typed: "spiderman" finds "Spider-Man", "amelie" finds "Amélie". */
const searchable = (text: string) =>
  text
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

const TYPE_FILTERS: { id: MediaType | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "movie", label: "Films" },
  { id: "tv", label: "TV series" },
];

/** Services offered as watchlist filters, named as TMDB names them. */
const WATCHLIST_SERVICES = [
  { name: "Disney Plus", label: "Disney+" },
  { name: "Netflix", label: "Netflix" },
  { name: "Amazon Prime Video", label: "Prime Video" },
];

function WatchlistPanel({
  items: allItems,
  entries,
  library,
  franchiseNameFor,
  inSeries,
  active,
  onAdd,
  onPick,
  onOpenRated,
}: {
  items: WatchItem[];
  entries: Entry[];
  library: Library;
  franchiseNameFor: (key: string, info: TitleFile | undefined) => string | undefined;
  inSeries: (key: string, info: TitleFile | undefined) => boolean | undefined;
  active: boolean;
  onAdd: (item: SearchResult) => void;
  onPick: (item: WatchItem) => void;
  onOpenRated: (item: SearchResult) => void;
}) {
  const [query, setQuery] = useState("");
  const { results, loading, error } = useSearch(query, ["movie", "tv"]);
  const rated = useMemo(() => new Map(entries.map((e) => [e.key, e])), [entries]);
  const listed = useMemo(() => new Set(allItems.map((i) => i.key)), [allItems]);
  const [myServices, setMyServices] = useMyServices();
  const { infoOf } = library;

  const servicesOf = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const i of allItems) {
      const w = infoOf[i.key]?.watch;
      if (w) map.set(i.key, [...w.stream, ...w.free].map((p) => p.name));
    }
    return map;
  }, [allItems, infoOf]);
  const services = useMemo(
    () => WATCHLIST_SERVICES.map((s) => ({ ...s, count: [...servicesOf.values()].filter((names) => names.includes(s.name)).length })),
    [servicesOf],
  );
  // Nothing is filtered until we know where at least one title is streaming.
  const picked = useMemo(
    () => (servicesOf.size ? WATCHLIST_SERVICES.map((s) => s.name).filter((name) => myServices.includes(name)) : []),
    [myServices, servicesOf],
  );
  // Films that stand alone. Null until we know which ones do.
  const standalone = useMemo(() => {
    const known = allItems.filter((i) => i.type === "movie" && inSeries(i.key, infoOf[i.key]) !== undefined);
    return known.length ? new Set(known.filter((i) => !inSeries(i.key, infoOf[i.key])).map((i) => i.key)) : null;
  }, [allItems, infoOf, inSeries]);
  const [onlyStandalone, setOnlyStandalone] = useState(false);
  const [find, setFind] = useState("");
  const [typeFilter, setTypeFilter] = useState<MediaType | "all">("all");
  const filterStandalone = onlyStandalone && standalone !== null && typeFilter !== "tv";
  const needle = searchable(find);
  const items = useMemo(
    () =>
      allItems.filter(
        (i) =>
          (!picked.length || servicesOf.get(i.key)?.some((s) => picked.includes(s))) &&
          (!filterStandalone || standalone?.has(i.key)) &&
          (typeFilter === "all" || i.type === typeFilter) &&
          // By title, or by the franchise on its banner.
          (!needle ||
            searchable(i.title).includes(needle) ||
            searchable(franchiseNameFor(i.key, infoOf[i.key]) ?? "").includes(needle)),
      ),
    [allItems, picked, servicesOf, filterStandalone, standalone, typeFilter, needle, franchiseNameFor, infoOf],
  );
  const minutesOf = useMinutesOf(items);

  const sections = useMemo(
    () =>
      (["movie", "tv"] as const).map((type) => {
        const list = items.filter((i) => i.type === type).sort((x, y) => y.addedAt - x.addedAt);
        return {
          type,
          label: type === "movie" ? "Films" : "TV series",
          items: list,
          ...sumMinutes(list, minutesOf),
        };
      }),
    [items, minutesOf],
  );
  const totalMinutes = sections.reduce((sum, sec) => sum + sec.minutes, 0);
  const totalPending = sections.some((sec) => sec.pending);
  const filtered = picked.length > 0 || filterStandalone || typeFilter !== "all" || needle !== "";
  const shownSections = sections.filter(
    (sec) =>
      (typeFilter === "all" || sec.type === typeFilter) &&
      (!filterStandalone || sec.type === "movie") &&
      (!needle || sec.items.length > 0 || items.length === 0), // a search only shows headings with matches
  );

  return (
    <section hidden={!active} className="space-y-8">
      <div className="space-y-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search to add to your watchlist…"
          aria-label="Search to add to watchlist"
          enterKeyHint="search"
          autoCorrect="off"
          className="w-full rounded-lg border border-line bg-panel px-4 py-3 text-base outline-none placeholder:text-muted focus:border-accent"
        />
        {error && (
          <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </p>
        )}
        {loading && <p className="text-sm text-muted">Searching…</p>}
        {!loading && !error && query.trim() && results.length === 0 && <p className="text-sm text-muted">No results.</p>}
        {results.length > 0 && (
          <div className={GRID}>
            {results.map((r) => {
              const key = entryKey(r.type, r.id);
              const entry = rated.get(key);
              return (
                <Tile
                  key={key}
                  item={r}
                  rating={entry?.rating}
                  label={listed.has(key) ? "✓ Listed" : "+ Add"}
                  onClick={() => (entry ? onOpenRated(r) : onAdd(r))}
                />
              );
            })}
          </div>
        )}
      </div>

      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <p className="text-sm text-muted">
            <span className="font-semibold text-[#e6edf3]">{items.length}</span> to watch
            {items.length > 0 && (
              <>
                {" "}
                · total watch time{" "}
                <span className="font-semibold tabular-nums text-[#e6edf3]">{watchTime(totalMinutes, totalPending)}</span>
              </>
            )}
          </p>
        </div>
        {allItems.length > 0 && (
          <div className="mb-6 space-y-3">
            <input
              type="search"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              placeholder="Find in your watchlist…"
              aria-label="Find in your watchlist"
              enterKeyHint="search"
              autoCorrect="off"
              className="w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-base outline-none placeholder:text-muted focus:border-accent"
            />
            <div role="group" aria-label="Show films or TV series" className="flex gap-2">
              {TYPE_FILTERS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={typeFilter === t.id}
                  onClick={() => setTypeFilter(t.id)}
                  className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium sm:flex-none sm:px-5 ${
                    typeFilter === t.id ? "border-accent bg-accent text-black" : "border-line bg-panel text-muted hover:border-accent hover:text-accent"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {servicesOf.size > 0 && (
          <div className="mb-6">
            <p className="mb-2 text-sm text-muted">Streaming in the UK on</p>
            <div
              role="group"
              aria-label="Filter by streaming service"
              className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
            >
              {[null, ...services].map((s) => {
                const on = s ? picked.includes(s.name) : picked.length === 0;
                return (
                  <button
                    key={s?.name ?? "__all"}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setMyServices(!s ? [] : on ? picked.filter((n) => n !== s.name) : [...picked, s.name])
                    }
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${
                      on ? "border-accent bg-accent text-black" : "border-line bg-panel text-muted hover:border-accent hover:text-accent"
                    }`}
                  >
                    {s ? `${s.label} ${s.count}` : "Anywhere"}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted">Data from JustWatch</p>
          </div>
        )}
        {standalone && typeFilter !== "tv" && (
          <button
            type="button"
            aria-pressed={filterStandalone}
            onClick={() => setOnlyStandalone(!onlyStandalone)}
            className={`mb-6 rounded-full border px-3 py-1.5 text-sm ${
              filterStandalone ? "border-accent bg-accent text-black" : "border-line bg-panel text-muted hover:border-accent hover:text-accent"
            }`}
          >
            Films not in a series {standalone.size}
          </button>
        )}
        {library.pending && <p className="mb-4 text-sm text-muted">Checking ratings and where these are streaming…</p>}
        {allItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-6 py-16 text-center">
            <p className="font-medium">Your watchlist is empty</p>
            <p className="mt-1 text-sm text-muted">Search above and tap a title to save it for later.</p>
          </div>
        ) : (
          <div className="space-y-8">
            {shownSections.map((sec) => (
              <div key={sec.type}>
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
                  {sec.label} <span className="ml-1 font-normal opacity-70">{sec.items.length}</span>
                  {sec.items.length > 0 && (
                    <span className="ml-2 font-normal normal-case tracking-normal opacity-70">
                      · {watchTime(sec.minutes, sec.pending)}
                    </span>
                  )}
                </h2>
                {sec.items.length === 0 ? (
                  <p className="text-sm text-muted">
                    No {sec.type === "movie" ? "films" : "TV series"} {filtered ? "match" : "on your watchlist yet"}.
                  </p>
                ) : (
                  <div className={GRID}>
                    {sec.items.map((i) => (
                      <Tile
                        key={i.key}
                        item={i}
                        imdb={infoOf[i.key]?.imdb}
                        banner={franchiseNameFor(i.key, infoOf[i.key])}
                        onClick={() => onPick(i)}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
            {items.some((i) => infoOf[i.key]?.imdb != null) && (
              <p className="text-xs text-muted">Ratings courtesy of IMDb (imdb.com). Used with permission.</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function WatchlistSheet({
  item,
  franchises,
  memberOf,
  unsynced,
  onFranchise,
  onWatched,
  onRemove,
  onActor,
  onClose,
}: {
  item: WatchItem;
  franchises: { id: string; name: string }[];
  memberOf: string[]; // franchise ids
  unsynced: boolean; // franchise changes can't reach Supabase
  onFranchise: (id: string, on: boolean) => void;
  onActor: (actor: CastMember) => void;
  onWatched: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet label={item.title} onClose={onClose} className="sm:max-w-sm">
      <h2 className="text-lg font-semibold leading-tight">{item.title}</h2>
      <p className="text-sm text-muted">
        {item.year || "—"} · {item.type === "movie" ? "Film" : "TV series"}
      </p>
      {describeFacts(item) && <p className="text-sm text-muted">{describeFacts(item)}</p>}
      <TitleInfo type={item.type} id={item.id} onActor={onActor} />
      {franchises.length > 0 && (
        <div className="mt-5" role="group" aria-label="Franchises">
          <p className="text-sm font-semibold">Franchises</p>
          <p className="mt-0.5 mb-2 text-xs text-muted">
            Tap to add this to a franchise or take it out.
            {unsynced && " Changes are only saved on this device for now."}
          </p>
          <div className="flex flex-wrap gap-2">
            {franchises.map((f) => {
              const on = memberOf.includes(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onFranchise(f.id, !on)}
                  className={`rounded-full border px-3 py-1.5 text-sm ${
                    on ? "border-accent bg-accent text-black" : "border-line bg-bg text-muted hover:border-accent hover:text-accent"
                  }`}
                >
                  {on ? "✓ " : "+ "}
                  {f.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="mt-5 flex flex-col gap-2">
        <button
          type="button"
          onClick={onWatched}
          className="rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-black hover:brightness-110"
        >
          Watched it — rate &amp; review
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="rounded-lg border border-line px-4 py-3 text-sm text-red-400 hover:bg-red-400/10"
        >
          Remove from watchlist
        </button>
        <button type="button" onClick={onClose} className="rounded-lg px-4 py-2.5 text-sm text-muted hover:text-[#e6edf3]">
          Cancel
        </button>
      </div>
    </Sheet>
  );
}

export default function Home() {
  const { entries, loaded, status: entriesStatus, save, remove, replaceAll, refresh } = useEntries();
  const watchlist = useWatchlist();
  const { edits, status: editStatus, setMember } = useFranchiseEdits();
  const status = worst(entriesStatus, watchlist.status);
  const [tab, setTabState] = useState<TabId>("movie");
  const [syncOpen, setSyncOpen] = useState(false);
  const [layers, setLayers] = useState<Layer[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const setTab = (next: TabId) => {
    if (next === tab) window.scrollTo({ top: 0, behavior: "smooth" });
    setTabState(next);
  };

  const tabs: { id: TabId; label: string; count: number }[] = [
    ...TABS.map((t) => ({ id: t.type as TabId, label: t.label, count: entries.filter((e) => e.type === t.type).length })),
    { id: "watchlist", label: "Watchlist", count: watchlist.items.length },
    { id: "insights", label: "Insights", count: 0 },
  ];

  const films = useMemo(() => entries.filter((e) => e.type === "movie"), [entries]);
  const series = useMemo(() => entries.filter((e) => e.type === "tv"), [entries]);
  // Watchlist titles can also be opened from an actor's page on the other tabs.
  const usesFranchises = tab === "watchlist" || tab === "insights" || layers.some((l) => l.kind === "watch");
  const filmLibrary = useLibrary("movie", films, tab === "movie" || usesFranchises);
  const seriesLibrary = useLibrary("tv", series, tab === "tv" || tab === "insights");
  const watchLibrary = useLibrary("watchlist", watchlist.items, usesFranchises);
  const {
    franchises,
    find: findFranchise,
    nameFor: franchiseNameFor,
    inSeries,
    options: franchiseOptions,
    franchisesOf,
    isBuiltIn,
    state: franchiseState,
    retry: retryFranchises,
  } = useFranchises({ films, series, library: filmLibrary, watchItems: watchlist.items, watchLibrary, edits, enabled: usesFranchises });
  const editsUnsynced = editStatus === "error" || editStatus === "offline";
  const setFranchise = (id: string, t: SearchResult, on: boolean) => setMember(id, t, on, isBuiltIn(id, entryKey(t.type, t.id)));

  const push = (layer: Layer) => setLayers((prev) => [...prev, layer]);
  const close = () => setLayers((prev) => prev.slice(0, -1));
  const openActor = (actor: CastMember) => push({ kind: "actor", actor });

  const addToWatchlist = async (r: SearchResult) => {
    const base = toWatchItem(r);
    watchlist.add(base);
    // Fill in episodes / duration once TMDB answers.
    const { minutes, episodes, seasons } = await getFacts(r.type, r.id);
    if (minutes || episodes || seasons) watchlist.update(base.key, { minutes, episodes, seasons });
  };

  const shelf: Shelf = {
    rated: useMemo(() => new Map(entries.map((e) => [e.key, e])), [entries]),
    listed: useMemo(() => new Set(watchlist.items.map((i) => i.key)), [watchlist.items]),
    onOpen: (item) => {
      const waiting = watchlist.items.find((i) => i.key === entryKey(item.type, item.id));
      push(waiting ? { kind: "watch", item: waiting } : { kind: "rate", item });
    },
    onToggleWatchlist: (item) => {
      const key = entryKey(item.type, item.id);
      if (watchlist.items.some((i) => i.key === key)) watchlist.remove(key);
      else addToWatchlist(item);
    },
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ version: 2, entries, watchlist: watchlist.items }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reel-ratings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      // v1 exports were a bare array of ratings; v2 is { entries, watchlist }.
      const rawEntries: unknown = Array.isArray(data) ? data : data?.entries;
      const rawWatchlist: unknown = Array.isArray(data) ? [] : (data?.watchlist ?? []);
      if (!Array.isArray(rawEntries) || !Array.isArray(rawWatchlist)) throw new Error("bad shape");
      const valid = rawEntries.filter(
        (e): e is Entry =>
          e &&
          typeof e.id === "number" &&
          (e.type === "movie" || e.type === "tv") &&
          typeof e.title === "string" &&
          typeof e.rating === "number",
      );
      const merged = new Map(entries.map((e) => [e.key, e]));
      for (const raw of valid) {
        const e: Entry = {
          ...outOfTen(raw), // older exports are out of 5
          key: entryKey(raw.type, raw.id),
          review: raw.review ?? "",
          groups: Array.isArray(raw.groups) ? normalizeGroups(raw.groups.filter((g) => typeof g === "string")) : [],
          year: raw.year ?? "",
          poster: raw.poster ?? null,
          watched: raw.watched ?? "",
          updatedAt: raw.updatedAt ?? Date.now(),
        };
        const current = merged.get(e.key);
        if (!current || e.updatedAt >= current.updatedAt) merged.set(e.key, e);
      }
      replaceAll([...merged.values()]);

      // Merge the watchlist by key; anything already rated doesn't belong on it.
      const list = new Map(watchlist.items.map((i) => [i.key, i]));
      let addedToList = 0;
      for (const raw of rawWatchlist) {
        if (!raw || typeof raw.id !== "number" || (raw.type !== "movie" && raw.type !== "tv") || typeof raw.title !== "string")
          continue;
        const key = entryKey(raw.type, raw.id);
        if (merged.has(key)) continue;
        if (!list.has(key)) addedToList++;
        list.set(key, {
          key,
          id: raw.id,
          type: raw.type,
          title: raw.title,
          year: raw.year ?? "",
          poster: raw.poster ?? null,
          minutes: raw.minutes,
          episodes: raw.episodes,
          seasons: raw.seasons,
          addedAt: raw.addedAt ?? Date.now(),
        });
      }
      for (const key of merged.keys()) list.delete(key);
      watchlist.replaceAll([...list.values()]);

      const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
      setNotice(`Imported ${plural(valid.length, "rating")} and ${addedToList} new watchlist ${addedToList === 1 ? "title" : "titles"}.`);
    } catch {
      setNotice("Import failed: that file isn't a valid Movie Tracker export.");
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-safe-4 pt-safe pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-16">
      <header className="flex items-center justify-between gap-3 py-4 sm:py-5">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
          <span className="text-accent">●</span> Movie Tracker
        </h1>
        <button
          type="button"
          onClick={() => setSyncOpen(true)}
          aria-label={`Sync and backup: ${STATUS_TEXT[status]}`}
          className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:border-accent hover:text-accent"
        >
          <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status]}`} aria-hidden />
          {status === "local" ? "Backup" : "Sync"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importJson(f);
            e.target.value = "";
          }}
        />
      </header>

      {notice && (
        <p
          role="status"
          onClick={() => setNotice(null)}
          className="mb-4 cursor-pointer rounded-lg border border-line bg-panel px-4 py-2 text-sm"
        >
          {notice}
        </p>
      )}

      {/* Tabs: underline row on larger screens, iOS-style bar pinned to the bottom on phones. */}
      <nav className="mb-6 hidden gap-1 border-b border-line sm:flex" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${
              tab === t.id ? "border-accent text-accent" : "border-transparent text-muted hover:text-[#e6edf3]"
            }`}
          >
            {t.label} <span className="ml-1 text-xs opacity-70">{loaded && t.id !== "insights" ? t.count : ""}</span>
          </button>
        ))}
      </nav>
      <nav
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-bg/90 px-safe-4 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg sm:hidden"
        role="tablist"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-medium ${
              tab === t.id ? "text-accent" : "text-muted"
            }`}
          >
            {TAB_ICONS[t.id]}
            <span>
              {t.label}
              {loaded && t.count > 0 && <span className="ml-1 opacity-70">{t.count}</span>}
            </span>
          </button>
        ))}
      </nav>

      <WatchlistPanel
        items={watchlist.items}
        entries={entries}
        library={watchLibrary}
        franchiseNameFor={franchiseNameFor}
        inSeries={inSeries}
        active={tab === "watchlist"}
        onAdd={addToWatchlist}
        onPick={(item) => push({ kind: "watch", item })}
        onOpenRated={(item) => push({ kind: "rate", item })}
      />

      {TABS.map((t) => (
        <TabPanel
          key={t.type}
          type={t.type}
          active={tab === t.type}
          entries={t.type === "movie" ? films : series}
          library={t.type === "movie" ? filmLibrary : seriesLibrary}
          onOpen={(item) => push({ kind: "rate", item })}
        />
      ))}

      {tab === "insights" && loaded && (
        <InsightsPanel
          entries={entries}
          libraries={[filmLibrary, seriesLibrary]}
          franchises={franchises}
          franchiseState={franchiseState}
          onRetryFranchises={retryFranchises}
          onOpenTitle={(e) => push({ kind: "rate", item: toResult(e) })}
          onOpenFranchise={(f) => push({ kind: "franchise", id: f.id })}
        />
      )}

      {syncOpen && (
        <SyncSheet
          status={status}
          canExport={entries.length > 0 || watchlist.items.length > 0}
          onImport={() => fileRef.current?.click()}
          onExport={exportJson}
          onSync={refresh}
          onClose={() => setSyncOpen(false)}
        />
      )}

      {layers.map((layer, depth) => {
        switch (layer.kind) {
          case "rate": {
            const key = entryKey(layer.item.type, layer.item.id);
            return (
              <RateModal
                key={`${depth}-${key}`}
                item={layer.item}
                existing={shelf.rated.get(key)}
                allGroups={normalizeGroups(entries.flatMap((e) => e.groups ?? []))}
                onSave={(e) => {
                  save(e);
                  watchlist.remove(e.key); // rated titles leave the watchlist
                  close();
                }}
                onRemove={(k) => {
                  remove(k);
                  close();
                }}
                onActor={openActor}
                onClose={close}
              />
            );
          }
          case "watch":
            return (
              <WatchlistSheet
                key={`${depth}-${layer.item.key}`}
                item={layer.item}
                franchises={franchiseOptions}
                memberOf={franchisesOf(layer.item.key, watchLibrary.infoOf[layer.item.key])}
                unsynced={editsUnsynced}
                onFranchise={(id, on) => setFranchise(id, toResult(layer.item), on)}
                onWatched={() => setLayers((prev) => [...prev.slice(0, -1), { kind: "rate", item: toResult(layer.item) }])}
                onRemove={() => {
                  watchlist.remove(layer.item.key);
                  close();
                }}
                onActor={openActor}
                onClose={close}
              />
            );
          case "actor":
            return <ActorSheet key={`${depth}-${layer.actor.id}`} actor={layer.actor} shelf={shelf} onClose={close} />;
          case "franchise": {
            const franchise = findFranchise(layer.id);
            return (
              franchise && (
                <FranchiseSheet
                  key={`${depth}-${layer.id}`}
                  franchise={franchise}
                  shelf={shelf}
                  unsynced={editsUnsynced}
                  onSet={(t, on) => setFranchise(franchise.id, t, on)}
                  onClose={close}
                />
              )
            );
          }
        }
      })}
    </div>
  );
}
