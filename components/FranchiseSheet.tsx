import ProgressBar from "./ProgressBar";
import Sheet from "./Sheet";
import TitleGrid, { type Shelf } from "./TitleGrid";
import { entryKey, type Franchise } from "@/lib/types";

/** A franchise's films: what's left first, then what you've rated. */
export default function FranchiseSheet({ franchise, shelf, onClose }: { franchise: Franchise; shelf: Shelf; onClose: () => void }) {
  const { name, films } = franchise;
  const isRated = (id: number) => shelf.rated.has(entryKey("movie", id));
  const seen = films.filter((f) => isRated(f.id));
  const left = films.filter((f) => !isRated(f.id));

  return (
    <Sheet
      label={name}
      onClose={onClose}
      footer={
        <button type="button" onClick={onClose} className="w-full rounded-lg border border-line px-4 py-2.5 text-sm hover:border-muted">
          Back
        </button>
      }
    >
      <h2 className="text-lg font-semibold leading-tight">{name}</h2>
      <p className="mt-1 mb-3 text-sm text-muted">
        {left.length === 0 ? `All ${films.length} films watched` : `${seen.length} of ${films.length} films watched`}
      </p>
      <ProgressBar value={seen.length} max={films.length} />
      {left.length > 0 && (
        <section className="mt-6">
          <h3 className="mb-3 text-sm font-semibold">
            Still to watch <span className="font-normal text-muted">{left.length}</span>
          </h3>
          <TitleGrid items={left} shelf={shelf} />
        </section>
      )}
      {seen.length > 0 && (
        <section className="mt-6">
          <h3 className="mb-3 text-sm font-semibold">
            Watched <span className="font-normal text-muted">{seen.length}</span>
          </h3>
          <TitleGrid items={seen} shelf={shelf} />
        </section>
      )}
    </Sheet>
  );
}
