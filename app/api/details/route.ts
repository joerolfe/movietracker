import { NextResponse } from "next/server";
import { detectGroups } from "@/lib/franchises";
import { imdbRating, warmImdb } from "@/lib/imdb";
import { tmdb } from "@/lib/tmdb";
import type { CastMember, Provider, WatchOptions } from "@/lib/types";

const PHOTO_BASE = "https://image.tmdb.org/t/p/w185";
const REGION = "GB"; // streaming services are listed for this country
const MAX_CAST = 20;
const MAX_SEASONS = 20; // TMDB allows at most 20 appended requests per call

interface Episode {
  runtime?: number | null;
  air_date?: string | null;
}

interface Credit {
  id: number;
  name: string;
  profile_path?: string | null;
  character?: string; // films
  roles?: { character?: string }[]; // series, one per character played
}

interface TmdbProvider {
  provider_name: string;
  logo_path?: string | null;
  display_priority?: number;
}

type RegionProviders = { link?: string } & Partial<Record<"flatrate" | "free" | "ads" | "rent" | "buy", TmdbProvider[]>>;

interface Details {
  "watch/providers"?: { results?: Record<string, RegionProviders> };
  overview?: string;
  external_ids?: { wikidata_id?: string | null; imdb_id?: string | null };
  credits?: { cast?: Credit[] };
  aggregate_credits?: { cast?: Credit[] };
  runtime?: number | null;
  episode_run_time?: number[];
  number_of_episodes?: number;
  number_of_seasons?: number;
  seasons?: { season_number: number }[];
  last_episode_to_air?: { runtime?: number | null } | null;
  production_companies?: { name: string }[];
  belongs_to_collection?: { id: number; name: string } | null;
  keywords?: { keywords?: { name: string }[]; results?: { name: string }[] };
}

/** Merge the variants of one service ("Netflix Standard with Ads") and keep TMDB's popularity order. */
function providers(...lists: (TmdbProvider[] | undefined)[]): Provider[] {
  const byName = new Map<string, Provider>();
  for (const p of lists.flatMap((l) => l ?? []).sort((a, b) => (a.display_priority ?? 999) - (b.display_priority ?? 999))) {
    const name = p.provider_name
      .trim()
      .replace(/\s+(basic |standard )?(free )?with ads$/i, "")
      .replace(/^netflix kids$/i, "Netflix");
    if (/^justwatch/i.test(name) || byName.has(name)) continue;
    byName.set(name, { name, logo: p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : null });
  }
  return [...byName.values()];
}

function watchOptions(d: Details): WatchOptions {
  const here = d["watch/providers"]?.results?.[REGION] ?? {};
  const stream = providers(here.flatrate);
  const has = new Set(stream.map((p) => p.name));
  return {
    stream,
    free: providers(here.free, here.ads).filter((p) => !has.has(p.name)),
    paid: providers(here.rent, here.buy),
    link: here.link ?? null,
  };
}

/** Top-billed cast in TMDB's billing order, one row per actor. */
function topCast(credits: Credit[]): CastMember[] {
  const byId = new Map<number, { credit: Credit; roles: Set<string> }>();
  for (const c of credits) {
    const roles = (c.roles?.map((r) => r.character) ?? [c.character]).map((r) => r?.trim()).filter((r): r is string => !!r);
    if (roles.length > 0 && roles.every((r) => /\(uncredited\)/i.test(r))) continue;
    const row = byId.get(c.id) ?? { credit: c, roles: new Set<string>() };
    roles.forEach((r) => row.roles.add(r));
    byId.set(c.id, row);
  }
  return [...byId.values()].slice(0, MAX_CAST).map(({ credit, roles }) => ({
    id: credit.id,
    name: credit.name,
    role: [...roles].slice(0, 3).join(" / "),
    photo: credit.profile_path ? `${PHOTO_BASE}${credit.profile_path}` : null,
  }));
}

/** Exact total from every season's episode runtimes, counting only episodes that have aired. */
async function seriesTotals(id: number, d: Details, key: string) {
  const fallback =
    d.episode_run_time?.find((m) => m > 0) ?? d.last_episode_to_air?.runtime ?? undefined;
  const seasonNumbers = (d.seasons ?? []).map((s) => s.season_number).filter((n) => n > 0);
  const base = { seasons: d.number_of_seasons, episodes: d.number_of_episodes };
  const estimate = () => ({
    ...base,
    minutes: base.episodes && fallback ? base.episodes * fallback : undefined,
  });
  if (seasonNumbers.length === 0 || seasonNumbers.length > MAX_SEASONS) return estimate();

  const data = await tmdb<Record<string, { episodes?: Episode[] }>>(`/tv/${id}`, key, {
    append_to_response: seasonNumbers.map((n) => `season/${n}`).join(","),
  });
  if (!data) return estimate();

  const today = new Date().toISOString().slice(0, 10);
  const aired = seasonNumbers
    .flatMap((n) => data[`season/${n}`]?.episodes ?? [])
    .filter((e) => !e.air_date || e.air_date <= today);
  if (aired.length === 0) return estimate();

  const known = aired.map((e) => e.runtime).filter((m): m is number => !!m && m > 0);
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : fallback;
  const minutes = known.reduce((a, b) => a + b, 0) + (aired.length - known.length) * (avg ?? 0);
  return { seasons: d.number_of_seasons, episodes: aired.length, minutes: minutes > 0 ? Math.round(minutes) : undefined };
}

/** GET /api/details?type=movie|tv&id=123 -> Details (see lib/details.ts) */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const id = Number(searchParams.get("id"));

  if ((type !== "movie" && type !== "tv") || !Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "type must be 'movie' or 'tv' and id a positive integer" }, { status: 400 });
  }

  const key = process.env.TMDB_API_KEY?.trim();
  if (!key) {
    return NextResponse.json({ error: "TMDB_API_KEY is not set." }, { status: 500 });
  }

  warmImdb();
  try {
    const d = await tmdb<Details>(`/${type}/${id}`, key, {
      // aggregate_credits covers every season; plain credits only has a series' latest one.
      append_to_response: type === "movie" ? "keywords,external_ids,watch/providers,credits" : "keywords,external_ids,watch/providers,aggregate_credits",
    });
    if (!d) return NextResponse.json({ error: "TMDB returned an error." }, { status: 502 });

    const groups = detectGroups({
      companies: (d.production_companies ?? []).map((c) => c.name),
      collection: d.belongs_to_collection?.name ?? null,
      keywords: (d.keywords?.keywords ?? d.keywords?.results ?? []).map((k) => k.name),
    });
    const [facts, imdb] = await Promise.all([
      type === "movie" ? { minutes: d.runtime || undefined } : seriesTotals(id, d, key),
      imdbRating(d.external_ids?.imdb_id).catch(() => undefined), // undefined: couldn't check
    ]);
    return NextResponse.json({
      groups,
      overview: d.overview ?? "",
      wikidataId: d.external_ids?.wikidata_id || undefined,
      collection: d.belongs_to_collection ? { id: d.belongs_to_collection.id, name: d.belongs_to_collection.name } : null,
      imdb: imdb && Math.round(imdb * 5) / 10, // out of 10 -> out of 5, like your ratings
      watch: watchOptions(d),
      cast: topCast((type === "movie" ? d.credits : d.aggregate_credits)?.cast ?? []),
      ...facts,
    });
  } catch {
    return NextResponse.json({ error: "Could not reach TMDB." }, { status: 502 });
  }
}
