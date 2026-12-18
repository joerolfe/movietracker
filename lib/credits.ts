import type { MediaType, SearchResult } from "./types";

/** One row of TMDB's person combined_credits. */
export interface PersonCredit {
  id: number;
  media_type: MediaType;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  character?: string;
  genre_ids?: number[];
  vote_count?: number;
  order?: number; // films: billing position
  episode_count?: number; // series
}

const NOT_ACTING = new Set([10763, 10764, 10767]); // news, reality, talk shows
const AS_SELF = /\b(self|himself|herself|themselves|uncredited|archive footage)\b/i;

/** How well known the title is (TMDB votes), scaled by how big the actor's part in it was. */
function fame(c: PersonCredit): number {
  const votes = c.vote_count ?? 0;
  if (c.media_type === "tv") {
    // Series collect far fewer votes than films, so a long-running part counts for more.
    const episodes = c.episode_count ?? 0;
    return votes * (episodes >= 20 ? 3 : episodes >= 6 ? 1.5 : 0.1);
  }
  const order = c.order ?? 99;
  return votes * (order <= 2 ? 1 : order <= 5 ? 0.6 : order <= 10 ? 0.25 : 0.05);
}

/** Real acting parts only (no talk shows or appearances as themselves), best known first. */
export function actingCredits(credits: PersonCredit[]): PersonCredit[] {
  return credits
    .filter((c) => !c.genre_ids?.some((g) => NOT_ACTING.has(g)) && !AS_SELF.test(c.character ?? ""))
    .sort((a, b) => fame(b) - fame(a));
}

export const creditTitle = (c: Pick<PersonCredit, "title" | "name">) => c.title ?? c.name ?? "";

/** Any TMDB list row -> the shape the app's tiles use. */
export function toTitle(type: MediaType, r: Omit<PersonCredit, "media_type">): SearchResult {
  return {
    id: r.id,
    type,
    title: creditTitle(r) || "Untitled",
    year: ((type === "movie" ? r.release_date : r.first_air_date) ?? "").slice(0, 4),
    poster: r.poster_path ? `https://image.tmdb.org/t/p/w342${r.poster_path}` : null,
    overview: "",
  };
}
