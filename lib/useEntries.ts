"use client";

import { useCallback, useMemo } from "react";
import { outOfTen, type Entry } from "./types";
import { useSyncedList } from "./useSyncedList";

// The first time a device syncs, its local rating wins only if it's newer.
const newer = (local: Entry, remote: Entry | undefined) => !remote || local.updatedAt > remote.updatedAt;

/** Ratings, stored locally and synced to Supabase when configured. */
export function useEntries() {
  const { items, loaded, status, commit, current, refresh } = useSyncedList<Entry>("entries", newer);
  const entries = useMemo(() => items.map(outOfTen), [items]);

  const save = useCallback(
    (entry: Entry) => commit([...current().filter((e) => e.key !== entry.key), entry]),
    [commit, current],
  );

  const remove = useCallback((key: string) => commit(current().filter((e) => e.key !== key)), [commit, current]);

  return { entries, loaded, status, save, remove, replaceAll: commit, refresh };
}
