"use client";

import { useCallback, useMemo, useState } from "react";
import ActorPhoto from "./ActorPhoto";
import Sheet from "./Sheet";
import type { CastMember } from "@/lib/types";
import { useKnownFor } from "@/lib/useKnownFor";

const MAX_SHOWN = 60;
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Narrows the list to titles featuring every picked actor. `casts` is the cast of each title
 * still showing, so the picker only offers actors that lead to at least one result.
 */
export default function ActorFilter({
  casts,
  selected,
  onChange,
  pending,
  failed,
  onRetry,
}: {
  casts: CastMember[][];
  selected: CastMember[];
  onChange: (next: CastMember[]) => void;
  pending: boolean;
  failed: number;
  onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);

  const options = useMemo(() => {
    if (!open) return [];
    const byId = new Map<number, { actor: CastMember; count: number }>();
    for (const actor of casts.flat()) {
      const row = byId.get(actor.id);
      if (row) row.count++;
      else byId.set(actor.id, { actor, count: 1 });
    }
    return [...byId.values()].sort((a, b) => b.count - a.count || a.actor.name.localeCompare(b.actor.name));
  }, [open, casts]);

  const isPicked = (a: CastMember) => selected.some((s) => s.id === a.id);
  const remove = (a: CastMember) => onChange(selected.filter((s) => s.id !== a.id));
  const q = fold(query.trim());
  const matches = options.filter((o) => !isPicked(o.actor) && fold(o.actor.name).includes(q));
  const shown = matches.slice(0, MAX_SHOWN);
  const knownFor = useKnownFor(shown.map((o) => o.actor.id));

  const chips = selected.map((a) => (
    <button
      key={a.id}
      type="button"
      onClick={() => remove(a)}
      aria-label={`Remove ${a.name} filter`}
      className="rounded-full border border-accent bg-accent px-3 py-1.5 text-sm text-black"
    >
      {a.name} <span aria-hidden>×</span>
    </button>
  ));

  return (
    <div className="mb-4 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full border border-line bg-panel px-3 py-1.5 text-sm text-muted hover:border-accent hover:text-accent"
      >
        {selected.length ? "+ Add actor" : "Filter by actor"}
      </button>
      {chips}

      {open && (
        <Sheet
          label="Filter by actor"
          onClose={close}
          footer={
            <button
              type="button"
              onClick={close}
              className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-black hover:brightness-110"
            >
              Show {casts.length} {casts.length === 1 ? "title" : "titles"}
            </button>
          }
        >
          <h2 className="text-lg font-semibold">Filter by actor</h2>
          <p className="mt-1 text-sm text-muted">Pick more than one to find titles they&apos;re in together.</p>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search actors…"
            aria-label="Search actors"
            autoCorrect="off"
            className="mt-3 w-full rounded-lg border border-line bg-bg px-3 py-2.5 text-base outline-none placeholder:text-muted focus:border-accent"
          />
          {selected.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{chips}</div>}
          {pending && <p className="mt-3 text-sm text-muted">Loading cast lists…</p>}
          {failed > 0 && (
            <p className="mt-3 text-sm text-muted">
              Couldn&apos;t load the cast for {failed} {failed === 1 ? "title" : "titles"}.{" "}
              <button type="button" onClick={onRetry} className="py-1 text-accent">
                Try again
              </button>
            </p>
          )}
          <ul className="mt-2 min-h-[40dvh]">
            {shown.map(({ actor, count }) => (
              <li key={actor.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange([...selected, actor]);
                    setQuery("");
                  }}
                  className="flex w-full items-center gap-3 rounded-lg py-2 text-left hover:text-accent"
                >
                  <ActorPhoto src={actor.photo} name={actor.name} className="h-10 w-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{actor.name}</span>
                    {knownFor[actor.id]?.length > 0 && (
                      <span className="line-clamp-2 text-xs text-muted">Most famous for {knownFor[actor.id].join(", ")}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">
                    {count} {count === 1 ? "title" : "titles"}
                  </span>
                </button>
              </li>
            ))}
            {!pending && matches.length === 0 && <li className="py-2 text-sm text-muted">No actors found.</li>}
            {matches.length > MAX_SHOWN && (
              <li className="py-2 text-sm text-muted">Search to see {matches.length - MAX_SHOWN} more.</li>
            )}
          </ul>
        </Sheet>
      )}
    </div>
  );
}
