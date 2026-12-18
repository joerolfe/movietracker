import { NextResponse } from "next/server";
import { toTitle, type PersonCredit } from "@/lib/credits";
import { FILM_LISTS, type FilmList } from "@/lib/franchises";
import { tmdb } from "@/lib/tmdb";
import type { Franchise, MediaType, Upcoming } from "@/lib/types";

type Film = Omit<PersonCredit, "media_type">;
const MAX_PAGES = 10;
const REGION = "GB"; // release dates are for this country

const today = () => new Date().toISOString().slice(0, 10);
const dateOf = (type: MediaType, t: Film) => (type === "movie" ? t.release_date : t.first_air_date) ?? "";

async function collection(id: number, key: string) {
  const data = await tmdb<{ name: string; parts?: Film[] }>(`/collection/${id}`, key);
  if (!data) throw new Error("TMDB returned an error");
  return { name: data.name.replace(/ collection$/i, ""), films: data.parts ?? [] };
}

async function allPages(page: (n: number) => Promise<{ results: Film[]; total_pages: number }>): Promise<Film[]> {
  const first = await page(1);
  const rest = await Promise.all(Array.from({ length: Math.max(0, Math.min(first.total_pages, MAX_PAGES) - 1) }, (_, i) => page(i + 2)));
  return [first, ...rest].flatMap((p) => p.results);
}

async function discover(params: Record<string, string>, key: string): Promise<Film[]> {
  const page = async (n: number) => {
    const data = await tmdb<{ results: Film[]; total_pages: number }>("/discover/movie", key, {
      "with_runtime.gte": "60",
      "vote_count.gte": "20",
      sort_by: "primary_release_date.asc",
      ...params,
      page: String(n),
    });
    if (!data) throw new Error("TMDB returned an error");
    return data;
  };
  return allPages(page);
}

/** Features someone directed. Their credits don't give running times, so shorts are dropped via discover. */
async function directedBy(person: number, key: string): Promise<Film[]> {
  const [credits, features] = await Promise.all([
    tmdb<{ crew?: (Film & { job?: string })[] }>(`/person/${person}/movie_credits`, key),
    discover({ with_crew: String(person), without_genres: "99,10770" }, key),
  ]);
  if (!credits) throw new Error("TMDB returned an error");
  const directed = credits.crew?.filter((c) => c.job === "Director") ?? [];
  const ids = new Set(directed.map((c) => c.id));
  return [...features.filter((f) => ids.has(f.id)), ...directed.filter((f) => dateOf("movie", f) > today())];
}

/** Discover's results plus what isn't out yet, which has no votes or running time to filter by. */
async function withUpcoming(
  date: "primary_release_date" | "first_air_date",
  params: Record<string, string>,
  search: (params: Record<string, string>) => Promise<Film[]>,
): Promise<Film[]> {
  const future = { ...params, "vote_count.gte": "0", "with_runtime.gte": "0", [`${date}.gte`]: today() };
  return (await Promise.all([search(params), search(future)])).flat();
}

async function single(type: MediaType, id: number, key: string): Promise<Film> {
  const data = await tmdb<Film>(`/${type}/${id}`, key);
  if (!data) throw new Error("TMDB returned an error");
  return data;
}

async function fromList(source: FilmList, key: string) {
  const [singles, directed, collections, found] = await Promise.all([
    Promise.all((source.films ?? []).map((id) => single("movie", id, key))),
    source.director ? directedBy(source.director, key) : [],
    Promise.all((source.collections ?? []).map(async (id) => ({ id, films: (await collection(id, key)).films }))),
    source.discover ? withUpcoming("primary_release_date", source.discover, (params) => discover(params, key)) : [],
  ]);
  const films = [
    ...singles,
    ...directed,
    ...collections.flatMap((c) => c.films),
    ...found.filter((f) => !source.onlyTitles || source.onlyTitles.test(f.title ?? "")),
  ].filter((f) => !source.exclude?.includes(f.id));
  const sections = (source.sections ?? []).map((s) => ({
    name: s.name,
    films: collections.filter((c) => s.collections.includes(c.id)).flatMap((c) => c.films.map((f) => f.id)),
  }));
  return { name: source.name, films, sections };
}

async function seriesFromList({ series }: FilmList, key: string): Promise<Film[]> {
  if (!series) return [];
  const search = (params: Record<string, string>) =>
    allPages(async (n) => {
      const data = await tmdb<{ results: Film[]; total_pages: number }>("/discover/tv", key, {
        sort_by: "first_air_date.asc",
        ...params,
        page: String(n),
      });
      if (!data) throw new Error("TMDB returned an error");
      return data;
    });
  const [singles, found] = await Promise.all([
    Promise.all((series.ids ?? []).map((id) => single("tv", id, key))),
    series.discover ? withUpcoming("first_air_date", series.discover, search) : [],
  ]);
  return [...singles, ...found].filter((s) => !series.exclude?.includes(s.id));
}

const unique = (titles: Film[]) => [...new Map(titles.map((t) => [t.id, t])).values()];

/** Drop duplicates and anything not out yet, and put the oldest first. */
function released(type: MediaType, titles: Film[]) {
  return unique(titles)
    .filter((t) => dateOf(type, t) && dateOf(type, t) <= today())
    .sort((a, b) => dateOf(type, a).localeCompare(dateOf(type, b)))
    .map((t) => toTitle(type, t));
}

/** When a film reaches cinemas here (or streaming, if it skips them). Null if TMDB doesn't say. */
async function localDate(id: number, key: string): Promise<string | null> {
  const data = await tmdb<{ results?: { iso_3166_1: string; release_dates: { type: number; release_date: string }[] }[] }>(
    `/movie/${id}/release_dates`,
    key,
  ).catch(() => null);
  const here = data?.results?.find((r) => r.iso_3166_1 === REGION)?.release_dates ?? [];
  // Types: 1 premiere, 2 limited, 3 cinema, 4 digital, 5 physical, 6 TV.
  for (const types of [[3], [2], [4, 6]]) {
    const [first] = here.filter((d) => types.includes(d.type)).map((d) => d.release_date.slice(0, 10)).sort();
    if (first) return first;
  }
  return null;
}

/** Titles with a release date still to come, soonest first. */
async function upcoming(films: Film[], series: Film[], key: string): Promise<Upcoming[]> {
  const future = (type: MediaType, titles: Film[]) => unique(titles).filter((t) => dateOf(type, t) > today());
  const dated = await Promise.all([
    ...future("movie", films).map(async (f) => {
      const here = await localDate(f.id, key);
      return { ...toTitle("movie", f), date: here && here > today() ? here : dateOf("movie", f) };
    }),
    ...future("tv", series).map((t) => ({ ...toTitle("tv", t), date: dateOf("tv", t) })),
  ]);
  return dated.sort((a, b) => a.date.localeCompare(b.date));
}

/** A wide picture for the franchise: the chosen film's, or the best known one's. */
function artwork(films: Film[], chosen?: number): string | null {
  const withArt = films.filter((f) => f.backdrop_path).sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0));
  const film = withArt.find((f) => f.id === chosen) ?? withArt[0];
  return film ? `https://image.tmdb.org/t/p/w780${film.backdrop_path}` : null;
}

/** GET /api/franchise?list=mcu or ?collection=10 -> its films and series in order, and what's coming */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const list = FILM_LISTS.find((f) => f.id === searchParams.get("list"));
  const id = Number(searchParams.get("collection"));
  if (!list && !(Number.isInteger(id) && id > 0)) {
    return NextResponse.json({ error: "unknown franchise" }, { status: 400 });
  }
  const key = process.env.TMDB_API_KEY?.trim();
  if (!key) return NextResponse.json({ error: "TMDB_API_KEY is not set." }, { status: 500 });

  try {
    const [{ name, films, sections }, series] = list
      ? await Promise.all([fromList(list, key), seriesFromList(list, key)])
      : [{ ...(await collection(id, key)), sections: [] }, []];
    return NextResponse.json({
      name,
      films: released("movie", films),
      series: released("tv", series),
      art: artwork(films, list?.art),
      sections,
      upcoming: await upcoming(films, series, key),
    } satisfies Franchise);
  } catch {
    return NextResponse.json({ error: "Could not load this franchise." }, { status: 502 });
  }
}
