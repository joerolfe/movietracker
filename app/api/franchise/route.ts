import { NextResponse } from "next/server";
import { toTitle, type PersonCredit } from "@/lib/credits";
import { FILM_LISTS, type FilmList } from "@/lib/franchises";
import { tmdb } from "@/lib/tmdb";
import type { Franchise, MediaType } from "@/lib/types";

type Film = Omit<PersonCredit, "media_type">;
const MAX_PAGES = 10;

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
  const directed = new Set(credits.crew?.filter((c) => c.job === "Director").map((c) => c.id));
  return features.filter((f) => directed.has(f.id));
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
    source.discover ? discover(source.discover, key) : [],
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
  const page = async (n: number) => {
    const data = await tmdb<{ results: Film[]; total_pages: number }>("/discover/tv", key, {
      sort_by: "first_air_date.asc",
      ...series.discover,
      page: String(n),
    });
    if (!data) throw new Error("TMDB returned an error");
    return data;
  };
  const [singles, found] = await Promise.all([
    Promise.all((series.ids ?? []).map((id) => single("tv", id, key))),
    series.discover ? allPages(page) : [],
  ]);
  return [...singles, ...found].filter((s) => !series.exclude?.includes(s.id));
}

/** Drop duplicates and anything not out yet, and put the oldest first. */
function released(type: MediaType, titles: Film[]) {
  const date = (t: Film) => (type === "movie" ? t.release_date : t.first_air_date) ?? "";
  const today = new Date().toISOString().slice(0, 10);
  return [...new Map(titles.map((t) => [t.id, t])).values()]
    .filter((t) => date(t) && date(t) <= today)
    .sort((a, b) => date(a).localeCompare(date(b)))
    .map((t) => toTitle(type, t));
}

/** A wide picture for the franchise: the chosen film's, or the best known one's. */
function artwork(films: Film[], chosen?: number): string | null {
  const withArt = films.filter((f) => f.backdrop_path).sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0));
  const film = withArt.find((f) => f.id === chosen) ?? withArt[0];
  return film ? `https://image.tmdb.org/t/p/w780${film.backdrop_path}` : null;
}

/** GET /api/franchise?list=mcu or ?collection=10 -> released films and series in order */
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
    } satisfies Franchise);
  } catch {
    return NextResponse.json({ error: "Could not load this franchise." }, { status: 502 });
  }
}
