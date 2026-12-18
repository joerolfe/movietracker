export type MediaType = "movie" | "tv";

export interface SearchResult {
  id: number;
  type: MediaType;
  title: string;
  year: string;
  poster: string | null;
  overview: string;
}

export interface Entry {
  key: string; // `${type}-${id}`
  id: number;
  type: MediaType;
  title: string;
  year: string;
  poster: string | null;
  rating: number; // 0-10, one decimal
  outOf: 10; // missing on ratings saved when the app was out of 5; see `outOfTen`
  review: string;
  groups?: string[]; // user-defined collections, e.g. "Marvel"
  minutes?: number; // total duration: film runtime, or all aired episodes for a series
  episodes?: number; // series only
  seasons?: number; // series only
  watched: string; // YYYY-MM-DD
  updatedAt: number;
}

export interface WatchItem {
  key: string; // `${type}-${id}`
  id: number;
  type: MediaType;
  title: string;
  year: string;
  poster: string | null;
  minutes?: number;
  episodes?: number;
  seasons?: number;
  addedAt: number;
}

export const entryKey = (type: MediaType, id: number) => `${type}-${id}`;

/** Clamp to 0-10 and snap to one decimal place. */
export function snapRating(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.min(10, Math.max(0, value));
  return Math.round(clamped * 10) / 10;
}

/**
 * Ratings used to be out of 5, and those rows are still stored that way, so double them when read.
 * The `outOf` marker means a rating can't be doubled twice. An unmarked rating above 5 can only be
 * a new one re-saved by a tab still running the old version, so it's already out of 10.
 */
export function outOfTen(entry: Omit<Entry, "outOf"> & { outOf?: number }): Entry {
  const rating = entry.outOf === 10 || entry.rating > 5 ? entry.rating : entry.rating * 2;
  return { ...entry, rating: snapRating(rating), outOf: 10 };
}

export function todayISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "2027-05-26" -> "26 May 2027" */
export const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Trim, drop empties and case-insensitive duplicates, keeping first-seen casing. */
export function normalizeGroups(groups: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of groups) {
    const name = g.trim().replace(/\s+/g, " ");
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      out.push(name);
    }
  }
  return out;
}

export interface CastMember {
  id: number; // TMDB person id
  name: string;
  role: string; // character name(s), "" when unknown
  photo: string | null;
}

export interface ActorCredit extends SearchResult {
  role: string;
}

export interface ActorProfile {
  name: string;
  photo: string | null;
  born: string | null; // YYYY-MM-DD
  died: string | null;
  birthplace: string | null;
  credits: ActorCredit[];
}

/** A title that isn't out yet. */
export interface Upcoming extends SearchResult {
  date: string; // YYYY-MM-DD, in the UK if known
}

export interface Franchise {
  name: string;
  films: SearchResult[]; // released films, oldest first
  series: SearchResult[]; // likewise; empty if there are none
  art: string | null; // wide picture from one of its films
  sections: { name: string; films: number[] }[]; // film ids; films in none are "other"
  upcoming: Upcoming[]; // soonest first
}

export interface Provider {
  name: string;
  logo: string | null;
}

/** Where a title can be watched in the UK. */
export interface WatchOptions {
  stream: Provider[]; // included with a subscription
  free: Provider[];
  paid: Provider[]; // rent or buy
  link: string | null;
}

/** Plot section of a title's Wikipedia article. `blocks` is empty when there isn't one. */
export interface PlotSummary {
  blocks: { heading: boolean; text: string }[];
  url: string | null;
}

export interface TitleFacts {
  minutes?: number;
  episodes?: number;
  seasons?: number;
}

/** 148 -> "2h 28m", 45 -> "45m". */
export function formatDuration(minutes: number): string {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** "3 seasons · 30 episodes · 25h 10m" / "2h 28m" — empty string when nothing is known. */
export function describeFacts(f: TitleFacts, compact = false): string {
  const parts: string[] = [];
  if (compact) {
    if (f.episodes) parts.push(`${f.episodes} ep${f.episodes === 1 ? "" : "s"}`);
    if (f.minutes) parts.push(formatDuration(f.minutes));
    return parts.join(" · ");
  }
  if (f.seasons) parts.push(`${f.seasons} season${f.seasons === 1 ? "" : "s"}`);
  if (f.episodes) parts.push(`${f.episodes} episode${f.episodes === 1 ? "" : "s"}`);
  if (f.minutes) parts.push(formatDuration(f.minutes));
  return parts.join(" · ");
}
