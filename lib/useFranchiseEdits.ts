"use client";

import { useCallback, useMemo } from "react";
import { franchiseHome } from "./franchises";
import { entryKey, type SearchResult } from "./types";
import { useSyncedList } from "./useSyncedList";

/**
 * One change to a franchise. Removed titles are keyed `${franchise id}:${type}-${id}`, and additions
 * the same with "add:" in front, along with what's needed to show the title. A whole franchise
 * the user took away is keyed `hidden:${franchise id}`.
 */
interface FranchiseEdit {
  key: string;
  removedAt?: number;
  added?: { franchise: string; title: SearchResult };
}

const missing = (_local: FranchiseEdit, remote: FranchiseEdit | undefined) => !remote;

export const removedKey = (franchise: string, title: string) => `${franchise}:${title}`;
const HIDDEN = "hidden:";
const addedKey = (franchise: string, title: string) => `add:${removedKey(franchise, title)}`;

export interface FranchiseEdits {
  removed: Set<string>; // see removedKey
  added: Record<string, SearchResult[]>; // by franchise id
  hidden: Set<string>; // franchise ids taken away completely
}

/** The same edit under its franchise's current id, for ones made before a collection became part of a list. */
function rehome(edit: FranchiseEdit): FranchiseEdit {
  if (edit.key.startsWith(HIDDEN)) return { ...edit, key: HIDDEN + franchiseHome(edit.key.slice(HIDDEN.length)) };
  const [, add = "", franchise, title] = edit.key.match(/^(add:)?([^:]+):(.+)$/) ?? [];
  if (!franchise) return edit;
  const home = franchiseHome(franchise);
  return { ...edit, key: `${add}${home}:${title}`, ...(edit.added && { added: { ...edit.added, franchise: home } }) };
}

/** Titles the user has added to or taken out of franchises, stored locally and synced like the other lists. */
export function useFranchiseEdits() {
  const { items, status, commit, current } = useSyncedList<FranchiseEdit>("removed", missing);

  const edits = useMemo((): FranchiseEdits => {
    const added: FranchiseEdits["added"] = {};
    const homed = items.map(rehome);
    for (const { added: a } of homed) if (a) (added[a.franchise] ??= []).push(a.title);
    const isHidden = (i: FranchiseEdit) => i.key.startsWith(HIDDEN);
    return {
      removed: new Set(homed.filter((i) => !i.added && !isHidden(i)).map((i) => i.key)),
      added,
      hidden: new Set(homed.filter(isHidden).map((i) => i.key.slice(HIDDEN.length))),
    };
  }, [items]);

  /** `builtIn`: the franchise has this title without the user adding it. */
  const setMember = useCallback(
    (franchise: string, t: SearchResult, on: boolean, builtIn: boolean) => {
      const title = entryKey(t.type, t.id);
      const keys = { removed: removedKey(franchise, title), added: addedKey(franchise, title) };
      const next = current().filter((i) => ![keys.removed, keys.added].includes(rehome(i).key));
      if (!on) next.push({ key: keys.removed, removedAt: Date.now() });
      else if (!builtIn) {
        const { id, type, title: name, year, poster } = t;
        next.push({ key: keys.added, added: { franchise, title: { id, type, title: name, year, poster, overview: "" } } });
      }
      commit(next);
    },
    [commit, current],
  );

  /** Take a whole franchise away, or bring it back with its titles as they were. */
  const setHidden = useCallback(
    (franchise: string, hidden: boolean) => {
      const key = HIDDEN + franchise;
      const next = current().filter((i) => rehome(i).key !== key);
      if (hidden) next.push({ key, removedAt: Date.now() });
      commit(next);
    },
    [commit, current],
  );

  return { edits, status, setMember, setHidden };
}
