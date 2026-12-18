"use client";

import { useEffect, useState } from "react";
import ActorPhoto from "./ActorPhoto";
import PlotSummary from "./PlotSummary";
import WhereToWatch from "./WhereToWatch";
import { getDetails, type Details } from "@/lib/details";
import type { CastMember, MediaType } from "@/lib/types";
import { useKnownFor } from "@/lib/useKnownFor";

/** "IMDb ★ 4.0 · you're 0.5 higher" */
function ImdbScore({ score, rating }: { score: number; rating?: number }) {
  const diff = rating === undefined ? null : Math.round((rating - score) * 10) / 10;
  return (
    <p className="text-sm text-muted">
      IMDb <span className="tabular-nums text-star">★ {score.toFixed(1)}</span>
      {diff !== null && (
        <span className="tabular-nums">
          {" "}
          · {diff === 0 ? "same as you" : `you're ${Math.abs(diff).toFixed(1)} ${diff > 0 ? "higher" : "lower"}`}
        </span>
      )}
    </p>
  );
}

/** IMDb score, description, where to watch and top-billed cast for one title. */
export default function TitleInfo({
  type,
  id,
  overview = "",
  rating,
  onActor,
}: {
  type: MediaType;
  id: number;
  overview?: string;
  rating?: number; // yours, to compare with IMDb's
  onActor: (actor: CastMember) => void;
}) {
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
  const knownFor = useKnownFor(cast.map((c) => c.id));
  const long = text.length > 180;

  return (
    <div className="mt-4 space-y-4">
      {loaded?.imdb != null && <ImdbScore score={loaded.imdb} rating={rating} />}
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

      {loaded?.watch && <WhereToWatch options={loaded.watch} />}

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
              <li key={c.id} className="w-[112px] shrink-0 text-center text-xs leading-snug">
                <button type="button" onClick={() => onActor(c)} className="group w-full">
                  <ActorPhoto src={c.photo} name={c.name} className="mx-auto h-16 w-16" />
                  <span className="mt-1.5 line-clamp-2 font-medium group-hover:text-accent">{c.name}</span>
                </button>
                {c.role && (
                  <p className="line-clamp-3 text-muted" title={c.role}>
                    {c.role}
                  </p>
                )}
                {knownFor[c.id]?.length > 0 && (
                  <p className="mt-1.5 line-clamp-4" title={knownFor[c.id].join(", ")}>
                    <span className="block text-muted">Most famous for</span>
                    {knownFor[c.id].slice(0, 2).join(", ")}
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
