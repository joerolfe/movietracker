import { NextResponse } from "next/server";
import { actingCredits, toTitle, type PersonCredit } from "@/lib/credits";
import { tmdb } from "@/lib/tmdb";
import type { ActorCredit, ActorProfile } from "@/lib/types";

interface Person {
  name: string;
  profile_path?: string | null;
  birthday?: string | null;
  deathday?: string | null;
  place_of_birth?: string | null;
  combined_credits?: { cast?: PersonCredit[] };
}

/** GET /api/person?id=123 -> ActorProfile, with credits best known first */
export async function GET(request: Request) {
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "id must be a positive integer" }, { status: 400 });
  const key = process.env.TMDB_API_KEY?.trim();
  if (!key) return NextResponse.json({ error: "TMDB_API_KEY is not set." }, { status: 500 });

  const p = await tmdb<Person>(`/person/${id}`, key, { append_to_response: "combined_credits" }).catch(() => null);
  if (!p) return NextResponse.json({ error: "Could not load this actor." }, { status: 502 });

  const credits = new Map<string, ActorCredit>(); // one row per title, even with several parts in it
  for (const c of actingCredits(p.combined_credits?.cast ?? [])) {
    const key = `${c.media_type}-${c.id}`;
    const seen = credits.get(key);
    if (!seen) credits.set(key, { ...toTitle(c.media_type, c), role: c.character ?? "" });
    else if (c.character && !seen.role.includes(c.character)) seen.role = [seen.role, c.character].filter(Boolean).join(" / ");
  }
  return NextResponse.json({
    name: p.name,
    photo: p.profile_path ? `https://image.tmdb.org/t/p/w185${p.profile_path}` : null,
    born: p.birthday ?? null,
    died: p.deathday ?? null,
    birthplace: p.place_of_birth ?? null,
    credits: [...credits.values()],
  } satisfies ActorProfile);
}
