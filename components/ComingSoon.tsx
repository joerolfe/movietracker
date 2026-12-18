"use client";

import type { Shelf } from "./TitleGrid";
import { entryKey, longDate, todayISO, type Upcoming } from "@/lib/types";
import type { FranchiseProgress } from "@/lib/useFranchises";

const DAY = 24 * 60 * 60 * 1000;

function countdown(date: string, today: string) {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / DAY);
  return days === 1 ? "Tomorrow" : `${days.toLocaleString("en-GB")} days`;
}

/** Titles from your franchises that aren't out yet, soonest first. */
export default function ComingSoon({
  franchises,
  shelf,
  onOpen,
}: {
  franchises: FranchiseProgress[];
  shelf: Shelf;
  onOpen: (t: Upcoming) => void;
}) {
  const today = todayISO();
  const found = new Map<string, Upcoming & { franchise: string }>();
  for (const f of franchises) {
    for (const t of f.upcoming) {
      const key = entryKey(t.type, t.id);
      if (t.date > today && !found.has(key)) found.set(key, { ...t, franchise: f.name });
    }
  }
  const items = [...found].sort(([, a], [, b]) => a.date.localeCompare(b.date));
  if (items.length === 0) return null;

  return (
    <section className="lg:col-span-2">
      <h2 className="text-lg font-semibold">Coming soon</h2>
      <p className="mt-1 text-sm text-muted">New films and series from your franchises.</p>
      <ul className="no-scrollbar -mx-4 mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4">
        {items.map(([key, t]) => {
          const listed = shelf.listed.has(key);
          return (
            <li key={key} className="flex w-32 shrink-0 snap-start flex-col">
              <button type="button" onClick={() => onOpen(t)} className="group block w-full text-left">
                <span className="relative block aspect-[2/3] overflow-hidden rounded-lg border border-line bg-panel group-hover:border-accent">
                  {t.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.poster} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full items-center justify-center p-2 text-center text-xs text-muted">No poster yet</span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black to-transparent px-2 pb-1.5 pt-6 text-sm font-semibold tabular-nums text-accent">
                    {countdown(t.date, today)}
                  </span>
                </span>
                <span className="mt-1.5 line-clamp-2 text-sm font-medium leading-snug">{t.title}</span>
                <span className="mt-0.5 block text-xs text-muted">{longDate(t.date)}</span>
                <span className="block truncate text-xs text-muted">{t.franchise}</span>
              </button>
              <button
                type="button"
                onClick={() => shelf.onToggleWatchlist(t)}
                aria-pressed={listed}
                aria-label={`${listed ? "Remove" : "Add"} ${t.title} ${listed ? "from" : "to"} watchlist`}
                className={`mt-auto pb-1 pt-1.5 text-left text-xs font-medium ${listed ? "text-muted" : "text-accent"}`}
              >
                {listed ? "✓ On watchlist" : "+ Watchlist"}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
