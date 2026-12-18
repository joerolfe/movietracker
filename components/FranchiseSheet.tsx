"use client";

import { useState } from "react";
import ProgressBar from "./ProgressBar";
import Sheet from "./Sheet";
import TitleGrid, { type Shelf, type TileAction } from "./TitleGrid";
import { entryKey, type SearchResult } from "@/lib/types";
import type { FranchiseProgress } from "@/lib/useFranchises";

const VIEWS = [
  { id: "films", label: "Films", type: "movie" },
  { id: "series", label: "Series", type: "tv" },
] as const;

function Section({ title, items, shelf, action }: { title: string; items: SearchResult[]; shelf: Shelf; action?: TileAction }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-6">
      <h3 className="mb-3 text-sm font-semibold">
        {title} <span className="font-normal text-muted">{items.length}</span>
      </h3>
      <TitleGrid items={items} shelf={shelf} action={action} />
    </section>
  );
}

/** A franchise's films or series: what's left first, then what you've rated. Edit mode takes titles out or puts them back. */
export default function FranchiseSheet({
  franchise,
  shelf,
  unsynced,
  onSet,
  onClose,
}: {
  franchise: FranchiseProgress;
  shelf: Shelf;
  unsynced: boolean; // removals can't reach Supabase
  onSet: (item: SearchResult, on: boolean) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<(typeof VIEWS)[number]["id"]>("films");
  const [editing, setEditing] = useState(false);
  // With no series left, the switch only shows while editing, so they can be put back.
  const hasSeries = franchise.series.length > 0 || (editing && franchise.removed.some((t) => t.type === "tv"));
  const view = hasSeries ? picked : "films";
  const items = franchise[view];
  const removed = franchise.removed.filter((t) => VIEWS.some((v) => v.id === view && v.type === t.type));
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
          onClick={() => setEditing(!editing)}
          aria-pressed={editing}
          className="relative shrink-0 rounded-lg bg-black/60 px-3 py-2 text-sm font-medium text-accent hover:bg-black/80"
        >
          {editing ? "Done" : "Edit"}
        </button>
      </div>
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
        <p className="mt-3 text-sm text-muted">
          Removed titles don&apos;t count towards this franchise. Your ratings and watchlist stay the same.
          {unsynced && " These changes are only saved on this device for now."}
        </p>
      )}
      <Section title="Still to watch" items={left} shelf={shelf} action={remove} />
      <Section title="Watched" items={seen} shelf={shelf} action={remove} />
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
