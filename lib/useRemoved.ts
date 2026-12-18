"use client";

import { useCallback, useMemo } from "react";
import { useSyncedList } from "./useSyncedList";

/** A title taken out of one franchise. `key` is `${franchise id}:${type}-${id}`. */
interface RemovedTitle {
  key: string;
  removedAt: number;
}

const missing = (_local: RemovedTitle, remote: RemovedTitle | undefined) => !remote;

export const removedKey = (franchise: string, title: string) => `${franchise}:${title}`;

/** Titles the user has taken out of a franchise, stored locally and synced like the other lists. */
export function useRemoved() {
  const { items, status, commit, current } = useSyncedList<RemovedTitle>("removed", missing);
  const keys = useMemo(() => new Set(items.map((i) => i.key)), [items]);

  const toggle = useCallback(
    (key: string) => {
      const others = current().filter((i) => i.key !== key);
      commit(others.length < current().length ? others : [...others, { key, removedAt: Date.now() }]);
    },
    [commit, current],
  );

  return { keys, status, toggle };
}
