"use client";

import { useState } from "react";
import ProgressBar from "./ProgressBar";
import Sheet from "./Sheet";
import TitleGrid, { type Shelf, type TileAction } from "./TitleGrid";
import { entryKey, type SearchResult } from "@/lib/types";
import type { FranchiseProgress } from "@/lib/useFranchises";
import { useSearch } from "@/lib/useSearch";

const VIEWS = [
  { id: "films", label: "Films", type: "movie" },
  { id: "series", label: "Series", type: "tv" },
] as const;

function Section({
  title,
  count,
  items,
  shelf,
  action,
}: {
  title: string;
  count?: string;
  items: SearchResult[];
  shelf: Shelf;
  action?: TileAction;
}) {
  if (items.length === 0) return null;
  return (
    <section className="mt-6">
      <h3 className="mb-3 text-sm font-semibold">
        {title} <span className="font-normal text-muted">{count ?? items.length}</span>
      </h3>
      <TitleGrid items={items} shelf={shelf} action={action} />
    </section>
  );
}

/** Search for anything to put in the franchise. */
function AddTitles({ franchise, shelf, onSet }: { franchise: FranchiseProgress; shelf: Shelf; onSet: (item: SearchResult, on: boolean) => void }) {
  const [query, setQuery] = useState("");
  const { results, loading, error } = useSearch(query, ["movie", "tv"]);
  const members = new Set([...franchise.films, ...franchise.series].map((t) => entryKey(t.type, t.id)));
  return (
    <div className="mt-3 rounded-xl border border-line bg-bg p-3">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search films and series to add…"
        aria-label={`Search for titles to add to ${franchise.name}`}
        enterKeyHint="search"
        autoCorrect="off"
        autoFocus
        className="w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-base outline-none placeholder:text-muted focus:border-accent"
      />
      {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      {loading && <p className="mt-3 text-sm text-muted">Searching…</p>}
      {!loading && !error && query.trim() && results.length === 0 && <p className="mt-3 text-sm text-muted">No results.</p>}
      {results.length > 0 && (
        <div className="mt-3 max-h-96 overflow-y-auto overscroll-contain">
          <TitleGrid
            items={results.map((t) => ({ ...t, role: t.type === "tv" ? "Series" : "Film" }))}
            shelf={shelf}
            action={(t) =>
              members.has(entryKey(t.type, t.id))
                ? { text: "✓ Added", label: (title) => `Take ${title} out of ${franchise.name}`, className: "text-muted", onClick: () => onSet(t, false) }
                : { text: "+ Add", label: (title) => `Add ${title} to ${franchise.name}`, className: "text-accent", onClick: () => onSet(t, true) }
            }
          />
        </div>
      )}
    </div>
  );
}

/** A franchise's films or series: what's left first, then what you've rated. Edit mode takes titles out or puts them back. */
export default function FranchiseSheet({
  franchise,
  shelf,
  unsynced,
  onSet,
  onHide,
  onClose,
}: {
  franchise: FranchiseProgress;
  shelf: Shelf;
  unsynced: boolean; // removals can't reach Supabase
  onSet: (item: SearchResult, on: boolean) => void;
  onHide: () => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<(typeof VIEWS)[number]["id"]>("films");
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(false); // removing it all can't be undone in the app
  // With no series left, the switch only shows while editing, so they can be put back.
  const hasSeries = franchise.series.length > 0 || (editing && franchise.removed.some((t) => t.type === "tv"));
  const view = hasSeries ? picked : "films";
  const items = franchise[view];
  const removed = franchise.removed.filter((t) => VIEWS.some((v) => v.id === view && v.type === t.type));
  const sections = view === "films" ? franchise.sections : [];
  const isRated = (t: SearchResult) => shelf.rated.has(entryKey(t.type, t.id));
  const seen = items.filter(isRated);
  const left = items.filter((t) => !isRated(t));
  const remove: TileAction | undefined = editing
    ? { text: "Remove", label: (title) => `Remove ${title} from ${franchise.name}`, className: "text-red-400", onClick: (t) => onSet(t, false) }
    : undefined;

  return (
    <Sheet
      label={franchise.name}
      onClose={onClose}
      footer={
        <button type="button" onClick={onClose} className="w-full rounded-lg border border-line px-4 py-2.5 text-sm hover:border-muted">
          Back
        </button>
      }
    >
      <div className={`relative flex items-end justify-between gap-3 overflow-hidden rounded-xl ${franchise.art ? "h-36 p-3" : ""}`}>
        {franchise.art && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={franchise.art} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <span className="absolute inset-0 bg-linear-to-t from-black/90 via-black/30 to-transparent" aria-hidden />
          </>
        )}
        <h2 className="relative min-w-0 text-xl font-semibold leading-tight">{franchise.name}</h2>
        <button
          type="button"
          onClick={() => {
            setEditing(!editing);
            setConfirming(false);
          }}
          aria-pressed={editing}
          className="relative shrink-0 rounded-lg bg-black/60 px-3 py-2 text-sm font-medium text-accent hover:bg-black/80"
        >
          {editing ? "Done" : "Edit"}
        </button>
      </div>
      <button
        type="button"
        onClick={() => setAdding(!adding)}
        aria-expanded={adding}
        className="mt-3 w-full rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-accent hover:border-accent"
      >
        {adding ? "Done adding" : "+ Add a film or series"}
      </button>
      {adding && <AddTitles franchise={franchise} shelf={shelf} onSet={onSet} />}
      {hasSeries && (
        <div role="group" aria-label="Show films or series" className="mt-3 flex gap-2">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setPicked(v.id)}
              aria-pressed={view === v.id}
              className={`flex-1 rounded-lg border px-4 py-2.5 text-sm font-medium ${
                view === v.id ? "border-accent bg-accent text-black" : "border-line bg-bg text-muted hover:border-accent hover:text-accent"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}
      <p className="mt-3 mb-3 text-sm text-muted">
        {items.length === 0
          ? `You've removed all the ${view}`
          : left.length === 0
            ? `All ${items.length} ${view} watched`
            : `${seen.length} of ${items.length} ${view} watched`}
      </p>
      <ProgressBar value={seen.length} max={items.length} />
      {editing && (
        <>
          <p className="mt-3 text-sm text-muted">
            Removed titles don&apos;t count towards this franchise. Your ratings and watchlist stay the same.
            {unsynced && " These changes are only saved on this device for now."}
          </p>
          {confirming ? (
            <div role="group" aria-label={`Remove ${franchise.name}?`} className="mt-3 rounded-xl border border-red-400/50 p-3">
              <p className="text-sm">Remove {franchise.name} for good? There&apos;s no button to bring it back.</p>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => setConfirming(false)} className="flex-1 rounded-lg border border-line px-4 py-2.5 text-sm">
                  Keep it
                </button>
                <button type="button" onClick={onHide} className="flex-1 rounded-lg bg-red-400 px-4 py-2.5 text-sm font-semibold text-black">
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="mt-3 w-full rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-red-400 hover:border-red-400"
            >
              Remove whole franchise
            </button>
          )}
        </>
      )}
      {sections.length > 0 ? (
        // In release order, so a timeline reads in sequence; your ratings show which you've seen.
        sections.map((s) => (
          <Section
            key={s.name}
            title={s.name}
            count={`${s.films.filter(isRated).length} of ${s.films.length}`}
            items={s.films}
            shelf={shelf}
            action={remove}
          />
        ))
      ) : (
        <>
          <Section title="Still to watch" items={left} shelf={shelf} action={remove} />
          <Section title="Watched" items={seen} shelf={shelf} action={remove} />
        </>
      )}
      {editing && (
        <Section
          title="Removed"
          items={removed}
          shelf={shelf}
          action={{ text: "Put back", label: (title) => `Put ${title} back in ${franchise.name}`, className: "text-accent", onClick: (t) => onSet(t, true) }}
        />
      )}
    </Sheet>
  );
}
