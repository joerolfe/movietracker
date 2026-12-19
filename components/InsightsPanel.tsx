"use client";

import { useMemo, useState } from "react";
import ComingSoon from "./ComingSoon";
import ProgressBar from "./ProgressBar";
import type { Shelf } from "./TitleGrid";
import type { FranchiseProgress } from "@/lib/useFranchises";
import type { Library } from "@/lib/useLibrary";
import type { Entry, Upcoming } from "@/lib/types";

const TOP = 5;
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}`;

interface Compared {
  entry: Entry;
  imdb: number;
  diff: number;
}

function verdict(average: number) {
  if (Math.abs(average) < 0.05) return "You rate the same as IMDb on average";
  return `You rate ${Math.abs(average).toFixed(1)} ${average > 0 ? "higher" : "lower"} than IMDb on average`;
}

function CompareList({ title, rows, onOpen }: { title: string; rows: Compared[]; onOpen: (e: Entry) => void }) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return null;
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">
        {title} <span className="font-normal text-muted">{rows.length}</span>
      </h3>
      <ul className="divide-y divide-line">
        {(all ? rows : rows.slice(0, TOP)).map(({ entry, imdb, diff }) => (
          <li key={entry.key}>
            <button type="button" onClick={() => onOpen(entry)} className="group flex w-full items-center gap-3 py-2 text-left">
              {entry.poster ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={entry.poster} alt="" loading="lazy" className="h-14 w-[37px] shrink-0 rounded object-cover" />
              ) : (
                <span className="h-14 w-[37px] shrink-0 rounded bg-panel" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium group-hover:text-accent">{entry.title}</span>
                <span className="block text-xs tabular-nums text-muted">
                  You <span className="text-star">★ {entry.rating.toFixed(1)}</span> · IMDb {imdb.toFixed(1)}
                </span>
              </span>
              <span className="text-sm font-semibold tabular-nums">{diff === 0 ? "Same" : signed(diff)}</span>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > TOP && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="py-2 text-sm text-accent">
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
}

function Progress({ label, seen, total }: { label: string; seen: number; total: number }) {
  return (
    <span className="mt-1.5 block">
      <span className="mb-1 flex justify-between gap-2 text-[11px] leading-none text-white/80">
        <span>{label}</span>
        <span className="tabular-nums">{total === 0 ? "All removed" : `${seen} of ${total}`}</span>
      </span>
      <ProgressBar value={seen} max={total} className="bg-white/25" />
    </span>
  );
}

/** Every film and series rated, leaving out any the user removed. */
function isComplete(f: FranchiseProgress) {
  const total = f.films.length + f.series.length;
  return total > 0 && f.seen + f.seenSeries === total;
}

function FranchiseList({ items, onOpen }: { items: FranchiseProgress[]; onOpen: (f: FranchiseProgress) => void }) {
  return (
    <ul className="mt-3 grid grid-cols-2 gap-3">
      {items.map((f) => (
        <li key={f.id}>
          <button
            type="button"
            onClick={() => onOpen(f)}
            className="group relative flex h-40 w-full flex-col justify-end overflow-hidden rounded-xl border border-line bg-panel p-3 text-left transition hover:border-accent active:scale-[0.97]"
          >
            {f.art && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={f.art}
                alt=""
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-105"
              />
            )}
            <span className="absolute inset-0 bg-linear-to-t from-black/95 via-black/55 to-transparent" aria-hidden />
            <span className="relative block w-full">
              <span className="line-clamp-2 text-sm font-semibold leading-tight text-white">{f.name}</span>
              <Progress label="Films" seen={f.seen} total={f.films.length} />
              {f.series.length > 0 && <Progress label="Series" seen={f.seenSeries} total={f.series.length} />}
            </span>
            {isComplete(f) && (
              <span className="absolute right-2 top-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-black">✓ Complete</span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function InsightsPanel({
  entries,
  libraries,
  franchises,
  hiddenFranchises,
  onRestoreFranchise,
  franchiseState,
  onRetryFranchises,
  onOpenTitle,
  onOpenFranchise,
  shelf,
  onOpenUpcoming,
}: {
  entries: Entry[];
  libraries: Library[];
  franchises: FranchiseProgress[];
  hiddenFranchises: FranchiseProgress[];
  onRestoreFranchise: (id: string) => void;
  franchiseState: "loading" | "done" | "partial";
  onRetryFranchises: () => void;
  onOpenTitle: (e: Entry) => void;
  onOpenFranchise: (f: FranchiseProgress) => void;
  shelf: Shelf;
  onOpenUpcoming: (t: Upcoming) => void;
}) {
  const infos = libraries.map((l) => l.infoOf);
  const compared = entries
    .flatMap((entry): Compared[] => {
      const imdb = infos.map((i) => i[entry.key]?.imdb).find((s) => s != null);
      return imdb == null ? [] : [{ entry, imdb, diff: Math.round((entry.rating - imdb) * 10) / 10 }];
    })
    .sort((a, b) => b.diff - a.diff || a.entry.title.localeCompare(b.entry.title));
  const average = useMemo(() => compared.reduce((s, c) => s + c.diff, 0) / (compared.length || 1), [compared]);
  const higher = compared.filter((c) => c.diff > 0);
  const lower = compared.filter((c) => c.diff < 0).reverse();
  const same = compared.filter((c) => c.diff === 0); // both scores have one decimal, so this is an exact match

  const pending = libraries.some((l) => l.pending);
  const failed = libraries.reduce((n, l) => n + l.failed, 0);

  const [showOthers, setShowOthers] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const completed = franchises.filter(isComplete);
  const ongoing = franchises.filter((f) => !isComplete(f));
  const featured = ongoing.filter((f) => f.featured);
  const waiting = ongoing.filter((f) => !f.featured && f.waiting);
  const others = ongoing.filter((f) => !f.featured && !f.waiting);

  return (
    <div className="space-y-10 lg:grid lg:grid-cols-2 lg:gap-10 lg:space-y-0">
      <ComingSoon franchises={franchises} shelf={shelf} onOpen={onOpenUpcoming} />
      <section>
        <h2 className="text-lg font-semibold">You vs IMDb</h2>
        {entries.length === 0 ? (
          <p className="mt-1 text-sm text-muted">Rate a few films or series to see how you compare.</p>
        ) : pending && compared.length === 0 ? (
          <p className="mt-1 text-sm text-muted">Loading IMDb ratings…</p>
        ) : compared.length === 0 ? (
          !failed && <p className="mt-1 text-sm text-muted">No IMDb ratings found for your titles.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              {verdict(average)}, across {compared.length} {compared.length === 1 ? "title" : "titles"}.
            </p>
            <div className="mt-5 space-y-6">
              <CompareList title="You liked more" rows={higher} onOpen={onOpenTitle} />
              <CompareList title="You liked less" rows={lower} onOpen={onOpenTitle} />
              <CompareList title="You agreed" rows={same} onOpen={onOpenTitle} />
            </div>
            <p className="mt-3 text-xs text-muted">Information courtesy of IMDb (imdb.com). Used with permission.</p>
          </>
        )}
        {failed > 0 && (
          <p className="mt-3 text-sm text-muted">
            Couldn&apos;t load {failed} {failed === 1 ? "title" : "titles"}.{" "}
            <button type="button" onClick={() => libraries.forEach((l) => l.failed && l.retry())} className="py-1 text-accent">
              Try again
            </button>
          </p>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">Franchise progress</h2>
        <p className="mt-1 text-sm text-muted">Films and series you&apos;ve rated from each franchise. Tap one to see what&apos;s left.</p>
        <FranchiseList items={featured} onOpen={onOpenFranchise} />
        {waiting.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold">
              From your watchlist <span className="font-normal text-muted">{waiting.length}</span>
            </h3>
            <FranchiseList items={waiting} onOpen={onOpenFranchise} />
          </div>
        )}
        {showOthers && <FranchiseList items={others} onOpen={onOpenFranchise} />}
        {others.length > 0 && (
          <button type="button" onClick={() => setShowOthers(!showOthers)} aria-expanded={showOthers} className="py-2 text-sm text-accent">
            {showOthers ? "Show fewer" : `Show ${others.length} more you've started`}
          </button>
        )}
        {completed.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold">
              Completed <span className="font-normal text-muted">{completed.length}</span>
            </h3>
            <FranchiseList items={completed} onOpen={onOpenFranchise} />
          </div>
        )}
        {hiddenFranchises.length > 0 && (
          <div className="mt-4">
            <button type="button" onClick={() => setShowHidden(!showHidden)} aria-expanded={showHidden} className="py-2 text-sm text-accent">
              {showHidden ? "Hide removed franchises" : `Removed franchises (${hiddenFranchises.length})`}
            </button>
            {showHidden && (
              <ul className="divide-y divide-line">
                {hiddenFranchises.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-3 py-1">
                    <span className="min-w-0 truncate text-sm">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => onRestoreFranchise(f.id)}
                      aria-label={`Put ${f.name} back`}
                      className="shrink-0 px-2 py-2.5 text-sm font-medium text-accent"
                    >
                      Put back
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {franchiseState === "loading" && <p className="mt-2 text-sm text-muted">Loading franchises…</p>}
        {franchiseState === "partial" && (
          <p className="mt-2 text-sm text-muted">
            Some franchises couldn&apos;t be loaded.{" "}
            <button type="button" onClick={onRetryFranchises} className="py-1 text-accent">
              Try again
            </button>
          </p>
        )}
      </section>
    </div>
  );
}
