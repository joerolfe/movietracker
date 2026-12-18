"use client";

import { useEffect, useState } from "react";
import ActorPhoto from "./ActorPhoto";
import PlotSummary from "./PlotSummary";
import { getDetails, type Details } from "@/lib/details";
import type { MediaType } from "@/lib/types";

/** Description and top-billed cast for one title. */
export default function TitleInfo({ type, id, overview = "" }: { type: MediaType; id: number; overview?: string }) {
  const [details, setDetails] = useState<Details | "error" | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getDetails(type, id).then(
      (d) => !cancelled && setDetails(d),
      () => !cancelled && setDetails("error"),
    );
    return () => {
      cancelled = true;
    };
  }, [type, id]);

  const loaded = details && details !== "error" ? details : null;
  const text = loaded?.overview || overview;
  const cast = loaded?.cast ?? [];
  const long = text.length > 180;

  return (
    <div className="mt-4 space-y-4">
      {text ? (
        <div>
          <p className={`text-sm leading-relaxed ${long && !expanded ? "line-clamp-3" : ""}`}>{text}</p>
          {long && (
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              aria-expanded={expanded}
              className="-mb-1 py-1 text-sm text-accent"
            >
              {expanded ? "Show less" : "Read more"}
            </button>
          )}
        </div>
      ) : (
        loaded && <p className="text-sm text-muted">No description available.</p>
      )}

      <PlotSummary type={type} id={id} />

      {details === null && <p className="text-sm text-muted">Loading cast…</p>}
      {details === "error" && (
        <p className="text-sm text-muted">Couldn&apos;t load the {text ? "cast" : "description and cast"}.</p>
      )}
      {cast.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm text-muted">Cast</h3>
          <ul
            tabIndex={0}
            aria-label="Cast"
            className="-mx-5 flex gap-3 overflow-x-auto overscroll-x-contain px-5 pb-2 [scrollbar-width:thin]"
          >
            {cast.map((c) => (
              <li key={c.id} className="w-[84px] shrink-0 text-center text-xs leading-snug">
                <ActorPhoto src={c.photo} name={c.name} className="mx-auto h-16 w-16" />
                <p className="mt-1.5 line-clamp-2 font-medium">{c.name}</p>
                {c.role && (
                  <p className="line-clamp-3 text-muted" title={c.role}>
                    {c.role}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
