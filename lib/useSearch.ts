"use client";

import { useEffect, useState } from "react";
import type { MediaType, SearchResult } from "./types";

/** Titles on TMDB matching what's typed, shortly after typing stops. */
export function useSearch(query: string, types: MediaType[]) {
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typesKey = types.join(",");

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the query is cleared
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const lists = await Promise.all(
          typesKey.split(",").map(async (type) => {
            const res = await fetch(`/api/search?type=${type}&q=${encodeURIComponent(q)}`, {
              signal: controller.signal,
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error ?? "Search failed");
            return data.results as SearchResult[];
          }),
        );
        setResults(lists.flat());
        setError(null);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setResults([]);
        setError((err as Error).message);
      }
      setLoading(false);
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, typesKey]);

  return { results, loading, error };
}
