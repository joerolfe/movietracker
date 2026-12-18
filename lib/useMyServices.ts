"use client";

import { useCallback, useEffect, useState } from "react";

const KEY = "reel:services";

/** Streaming services picked in the watchlist filter, remembered on this device. */
export function useMyServices() {
  const [services, setServices] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
      if (Array.isArray(saved)) setServices(saved.filter((s) => typeof s === "string"));
    } catch {
      // unreadable; start with none picked
    }
  }, []);

  const update = useCallback((next: string[]) => {
    setServices(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage unavailable; still works for this session
    }
  }, []);

  return [services, update] as const;
}
