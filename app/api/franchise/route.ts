import { NextResponse } from "next/server";
import { toTitle, type PersonCredit } from "@/lib/credits";
import { FILM_LISTS, type FilmList } from "@/lib/franchises";
import { tmdb } from "@/lib/tmdb";
import type { Franchise } from "@/lib/types";

type Film = Omit<PersonCredit, "media_type">;
const MAX_PAGES = 10;

async function collection(id: number, key: string) {
  const data = await tmdb<{ name: string; parts?: Film[] }>(`/collection/${id}`, key);
  if (!data) throw new Error("TMDB returned an error");
  return { name: data.name.replace(/ collection$/i, ""), films: data.parts ?? [] };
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
  const first = await page(1);
  const rest = await Promise.all(Array.from({ length: Math.min(first.total_pages, MAX_PAGES) - 1 }, (_, i) => page(i + 2)));
  return [first, ...rest].flatMap((p) => p.results);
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

async function film(id: number, key: string): Promise<Film> {
  const data = await tmdb<Film>(`/movie/${id}`, key);
  if (!data) throw new Error("TMDB returned an error");
  return data;
}

async function fromList(source: FilmList, key: string): Promise<Film[]> {
  const [singles, directed, collections, found] = await Promise.all([
    Promise.all((source.films ?? []).map((id) => film(id, key))),
    source.director ? directedBy(source.director, key) : [],
    Promise.all((source.collections ?? []).map((id) => collection(id, key))),
    source.discover ? discover(source.discover, key) : [],
  ]);
  return [
    ...singles,
    ...directed,
    ...collections.flatMap((c) => c.films),
    ...found.filter((f) => !source.onlyTitles || source.onlyTitles.test(f.title ?? "")),
  ].filter((f) => !source.exclude?.includes(f.id));
}

/** GET /api/franchise?list=mcu or ?collection=10 -> released films in order */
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
    const { name, films } = list
      ? { name: list.name, films: await fromList(list, key) }
      : await collection(id, key);
    const today = new Date().toISOString().slice(0, 10);
    const released = [...new Map(films.map((f) => [f.id, f])).values()]
      .filter((f) => f.release_date && f.release_date <= today)
      .sort((a, b) => a.release_date!.localeCompare(b.release_date!));
    return NextResponse.json({ name, films: released.map((f) => toTitle("movie", f)) } satisfies Franchise);
  } catch {
    return NextResponse.json({ error: "Could not load this franchise." }, { status: 502 });
  }
}
