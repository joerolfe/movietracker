"use client";

import { useState } from "react";
import { getSummary } from "@/lib/summary";
import type { MediaType, PlotSummary as Summary } from "@/lib/types";

/** Full plot from Wikipedia. Closed by default because it gives away the ending; loaded on first open. */
export default function PlotSummary({ type, id }: { type: MediaType; id: number }) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<Summary | "loading" | "error" | null>(null);

  const toggle = async () => {
    setOpen(!open);
    if (open || (summary && summary !== "error")) return;
    setSummary("loading");
    try {
      setSummary(await getSummary(type, id));
    } catch {
      setSummary("error");
    }
  };

  const loaded = summary && typeof summary === "object" ? summary : null;

  return (
    <div className="rounded-lg border border-line">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:text-accent"
      >
        <span>
          Full summary <span className="text-muted">(contains spoilers)</span>
        </span>
        <span aria-hidden className={`text-muted transition-transform ${open ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-line px-3 py-3 text-sm leading-relaxed">
          {summary === "loading" && <p className="text-muted">Loading summary…</p>}
          {summary === "error" && <p className="text-muted">Couldn&apos;t load the summary. Close and reopen this to try again.</p>}
          {loaded?.blocks.length === 0 && <p className="text-muted">No full summary available for this title.</p>}
          {loaded?.blocks.map((b, i) =>
            b.heading ? (
              <h4 key={i} className="pt-1 font-semibold">
                {b.text}
              </h4>
            ) : (
              <p key={i}>{b.text}</p>
            ),
          )}
          {loaded?.url && (
            <p className="text-xs text-muted">
              {loaded.blocks.length > 0 ? "From " : "See "}
              <a href={loaded.url} target="_blank" rel="noreferrer" className="underline hover:text-accent">
                Wikipedia
              </a>
              {loaded.blocks.length > 0 && (
                <>
                  ,{" "}
                  <a
                    href="https://creativecommons.org/licenses/by-sa/4.0/"
                    target="_blank"
                    rel="noreferrer"
                    className="underline hover:text-accent"
                  >
                    CC BY-SA 4.0
                  </a>
                </>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
