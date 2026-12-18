import { entryKey, type Entry, type SearchResult } from "@/lib/types";

/** What the user has done with each title, and what tapping one does. Shared by the actor and franchise pages. */
export interface Shelf {
  rated: Map<string, Entry>;
  listed: Set<string>;
  onOpen: (item: SearchResult) => void;
  onToggleWatchlist: (item: SearchResult) => void;
}

/** Replaces the watchlist button under every title. */
export interface TileAction {
  text: string;
  label: (title: string) => string; // for screen readers
  className: string;
  onClick: (item: SearchResult) => void;
}

/** Posters with your rating, or a one-tap watchlist button on titles you haven't rated. */
export default function TitleGrid({
  items,
  shelf,
  action: actionFor,
}: {
  items: (SearchResult & { role?: string })[];
  shelf: Shelf;
  action?: TileAction | ((item: SearchResult) => TileAction);
}) {
  return (
    <ul className="grid grid-cols-3 gap-3">
      {items.map((item) => {
        const key = entryKey(item.type, item.id);
        const entry = shelf.rated.get(key);
        const action = typeof actionFor === "function" ? actionFor(item) : actionFor;
        const listed = shelf.listed.has(key);
        return (
          <li key={key} className="flex min-w-0 flex-col">
            <button type="button" onClick={() => shelf.onOpen(item)} className="group block w-full text-left">
              <div className="relative aspect-[2/3] overflow-hidden rounded-md border border-line bg-bg group-hover:border-accent">
                {item.poster ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.poster} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : null}
                {entry && (
                  <span className="absolute right-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-star">
                    ★ {entry.rating.toFixed(1)}
                  </span>
                )}
              </div>
              <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-snug">{item.title}</p>
              <p className="line-clamp-2 text-xs leading-snug text-muted">{[item.year, item.role].filter(Boolean).join(" · ")}</p>
            </button>
            {action && (
              <button
                type="button"
                onClick={() => action.onClick(item)}
                aria-label={action.label(item.title)}
                className={`mt-auto pt-1.5 pb-1 text-left text-xs font-medium ${action.className}`}
              >
                {action.text}
              </button>
            )}
            {!action && !entry && (
              <button
                type="button"
                onClick={() => shelf.onToggleWatchlist(item)}
                aria-pressed={listed}
                aria-label={`${listed ? "Remove" : "Add"} ${item.title} ${listed ? "from" : "to"} watchlist`}
                className={`mt-auto pt-1.5 pb-1 text-left text-xs font-medium ${listed ? "text-muted" : "text-accent"}`}
              >
                {listed ? "✓ On watchlist" : "+ Watchlist"}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
