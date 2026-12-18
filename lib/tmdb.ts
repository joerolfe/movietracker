const TMDB = "https://api.themoviedb.org/3";

/** Server-only TMDB GET, cached for a day. Null when TMDB answers with an error; throws if unreachable. */
export async function tmdb<T>(path: string, key: string, params: Record<string, string> = {}): Promise<T | null> {
  const url = new URL(`${TMDB}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const headers: Record<string, string> = { accept: "application/json" };
  // v4 read tokens are long JWTs (use Bearer); v3 keys are 32 chars (use api_key param).
  if (key.length > 40) headers.Authorization = `Bearer ${key}`;
  else url.searchParams.set("api_key", key);
  const res = await fetch(url, { headers, next: { revalidate: 86400 } });
  return res.ok ? ((await res.json()) as T) : null;
}
