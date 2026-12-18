"use client";

import { useCallback, useMemo } from "react";
import { entryKey, type SearchResult } from "./types";
import { useSyncedList } from "./useSyncedList";

/**
 * One change to who's in a franchise. Removals are keyed `${franchise id}:${type}-${id}`, and
 * additions the same with "add:" in front, along with what's needed to show the title.
 */
interface FranchiseEdit {
  key: string;
  removedAt?: number;
  added?: { franchise: string; title: SearchResult };
}

const missing = (_local: FranchiseEdit, remote: FranchiseEdit | undefined) => !remote;

export const removedKey = (franchise: string, title: string) => `${franchise}:${title}`;
const addedKey = (franchise: string, title: string) => `add:${removedKey(franchise, title)}`;

export interface FranchiseEdits {
  removed: Set<string>; // see removedKey
  added: Record<string, SearchResult[]>; // by franchise id
}

/** Titles the user has added to or taken out of franchises, stored locally and synced like the other lists. */
export function useFranchiseEdits() {
  const { items, status, commit, current } = useSyncedList<FranchiseEdit>("removed", missing);

  const edits = useMemo((): FranchiseEdits => {
    const added: FranchiseEdits["added"] = {};
    for (const { added: a } of items) if (a) (added[a.franchise] ??= []).push(a.title);
    return { removed: new Set(items.filter((i) => !i.added).map((i) => i.key)), added };
  }, [items]);

  /** `builtIn`: the franchise has this title without the user adding it. */
  const setMember = useCallback(
    (franchise: string, t: SearchResult, on: boolean, builtIn: boolean) => {
      const title = entryKey(t.type, t.id);
      const keys = { removed: removedKey(franchise, title), added: addedKey(franchise, title) };
      const next = current().filter((i) => i.key !== keys.removed && i.key !== keys.added);
      if (!on) next.push({ key: keys.removed, removedAt: Date.now() });
      else if (!builtIn) {
        const { id, type, title: name, year, poster } = t;
        next.push({ key: keys.added, added: { franchise, title: { id, type, title: name, year, poster, overview: "" } } });
      }
      commit(next);
    },
    [commit, current],
  );

  return { edits, status, setMember };
}
