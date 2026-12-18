import { NextResponse } from "next/server";
import { actingCredits, creditTitle, type PersonCredit } from "@/lib/credits";
import { tmdb } from "@/lib/tmdb";

const MAX_IDS = 10;
const TITLES = 3;

/** "The Avengers" and "Avengers: Endgame" -> "avengers", so sequels don't crowd out other work. */
function franchise(title: string): string {
  const base = title.toLowerCase().replace(/^the /, "").split(":")[0].trim();
  return base.replace(/\s+(part\s+)?(\d+|[ivx]+)$/, "") || base;
}

function knownFor(credits: PersonCredit[]): string[] {
  const best = new Map<string, string>(); // franchise -> its best-known title
  for (const c of actingCredits(credits)) {
    const title = creditTitle(c);
    if (title && !best.has(franchise(title))) best.set(franchise(title), title);
    if (best.size === TITLES) break;
  }
  return [...best.values()];
}

/** GET /api/known-for?ids=1,2,3 -> { [personId]: string[] }. People TMDB can't answer for are left out. */
export async function GET(request: Request) {
  const ids = [...new Set((new URL(request.url).searchParams.get("ids") ?? "").split(",").map(Number))];
  if (ids.length > MAX_IDS || ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    return NextResponse.json({ error: `ids must be 1-${MAX_IDS} positive integers` }, { status: 400 });
  }
  const key = process.env.TMDB_API_KEY?.trim();
  if (!key) return NextResponse.json({ error: "TMDB_API_KEY is not set." }, { status: 500 });

  const rows = await Promise.all(
    ids.map(async (id) => {
      const data = await tmdb<{ cast?: PersonCredit[] }>(`/person/${id}/combined_credits`, key).catch(() => null);
      return data && ([id, knownFor(data.cast ?? [])] as const);
    }),
  );
  return NextResponse.json(Object.fromEntries(rows.filter((r) => r !== null)));
}
