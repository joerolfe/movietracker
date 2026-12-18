"use client";

import { useEffect, useState } from "react";
import ActorPhoto from "./ActorPhoto";
import Sheet from "./Sheet";
import TitleGrid, { type Shelf } from "./TitleGrid";
import { entryKey, type ActorProfile } from "@/lib/types";

const STEP = 30;
const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Everything an actor has been in, split by whether you've rated it. */
export default function ActorSheet({
  actor,
  shelf,
  onClose,
}: {
  actor: { id: number; name: string; photo: string | null };
  shelf: Shelf;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<ActorProfile | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [shown, setShown] = useState(STEP);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/person?id=${actor.id}`)
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const data = (await res.json()) as ActorProfile;
        if (!cancelled) setProfile(data);
      })
      .catch(() => !cancelled && setProfile("error"));
    return () => {
      cancelled = true;
    };
  }, [actor.id, attempt]);

  const loaded = profile && profile !== "error" ? profile : null;
  const seen = loaded?.credits.filter((c) => shelf.rated.has(entryKey(c.type, c.id))) ?? [];
  const unseen = loaded?.credits.filter((c) => !shelf.rated.has(entryKey(c.type, c.id))) ?? [];
  const ratings = seen.map((c) => shelf.rated.get(entryKey(c.type, c.id))!.rating);
  const average = ratings.reduce((a, b) => a + b, 0) / ratings.length;

  return (
    <Sheet
      label={actor.name}
      onClose={onClose}
      footer={
        <button type="button" onClick={onClose} className="w-full rounded-lg border border-line px-4 py-2.5 text-sm hover:border-muted">
          Back
        </button>
      }
    >
      <div className="flex items-center gap-4">
        <ActorPhoto src={loaded?.photo ?? actor.photo} name={actor.name} className="h-20 w-20" />
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-tight">{actor.name}</h2>
          {loaded?.born && (
            <p className="mt-1 text-sm text-muted">
              Born {longDate(loaded.born)}
              {loaded.birthplace && `, ${loaded.birthplace}`}
            </p>
          )}
          {loaded?.died && <p className="text-sm text-muted">Died {longDate(loaded.died)}</p>}
        </div>
      </div>

      {profile === null && <p className="mt-5 text-sm text-muted">Loading films and series…</p>}
      {profile === "error" && (
        <p className="mt-5 text-sm text-muted">
          Couldn&apos;t load this actor.{" "}
          <button
            type="button"
            onClick={() => {
              setProfile(null);
              setAttempt(attempt + 1);
            }}
            className="py-1 text-accent"
          >
            Try again
          </button>
        </p>
      )}
      {loaded && (
        <div className="mt-5 space-y-6">
          {seen.length > 0 && (
            <section>
              <h3 className="mb-3 text-sm text-muted">
                <span className="font-semibold text-[#e6edf3]">You&apos;ve rated {seen.length}</span> · your average{" "}
                <span className="text-star">★ {average.toFixed(1)}</span>
              </h3>
              <TitleGrid items={seen} shelf={shelf} />
            </section>
          )}
          {unseen.length > 0 && (
            <section>
              <h3 className="mb-3 text-sm font-semibold">
                {seen.length > 0 ? "Not rated yet" : "Best known for"}{" "}
                <span className="font-normal text-muted">{unseen.length}</span>
              </h3>
              <TitleGrid items={unseen.slice(0, shown)} shelf={shelf} />
              {unseen.length > shown && (
                <button
                  type="button"
                  onClick={() => setShown(shown + STEP)}
                  className="mt-4 w-full rounded-lg border border-line px-4 py-2.5 text-sm hover:border-accent hover:text-accent"
                >
                  Show more
                </button>
              )}
            </section>
          )}
          {loaded.credits.length === 0 && <p className="text-sm text-muted">No acting credits listed.</p>}
        </div>
      )}
    </Sheet>
  );
}
