import type { CastMember, MediaType, TitleFacts, WatchOptions } from "./types";

export interface Details extends TitleFacts {
  groups: string[];
  overview: string;
  cast: CastMember[];
  wikidataId?: string;
  collection: { id: number; name: string } | null;
  imdb?: number | null; // IMDb rating halved to be out of 5; null if unrated, missing if it couldn't be checked
  watch: WatchOptions | null;
}

const cache = new Map<string, Promise<Details>>();

/**
 * Everything /api/details knows about a title: franchise suggestions, description, cast,
 * episode count and duration. Fetched once per page load and shared; rejects on failure,
 * after which the next call tries again.
 */
export function getDetails(type: MediaType, id: number): Promise<Details> {
  const key = `${type}-${id}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = fetch(`/api/details?type=${type}&id=${id}`).then(async (res) => {
      if (!res.ok) throw new Error("Could not load details");
      const data = (await res.json()) as Partial<Details>;
      return {
        ...data,
        groups: data.groups ?? [],
        overview: data.overview ?? "",
        cast: data.cast ?? [],
        collection: data.collection ?? null,
        watch: data.watch ?? null,
      };
    });
    hit.catch(() => cache.delete(key));
    cache.set(key, hit);
  }
  return hit;
}

/** Episodes / duration only; empty when they can't be loaded. */
export function getFacts(type: MediaType, id: number): Promise<TitleFacts> {
  return getDetails(type, id).then(
    ({ minutes, episodes, seasons }) => ({ minutes, episodes, seasons }),
    () => ({}),
  );
}
