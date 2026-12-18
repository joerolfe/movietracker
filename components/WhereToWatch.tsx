import type { Provider, WatchOptions } from "@/lib/types";

function Services({ label, items }: { label: string; items: Provider[] }) {
  return (
    <div className="flex gap-3">
      <dt className="w-16 shrink-0 pt-1.5 text-xs text-muted">{label}</dt>
      <dd className="flex min-w-0 flex-wrap gap-2">
        {items.map((p) => (
          <span key={p.name} className="flex items-center gap-2 rounded-lg bg-bg py-1 pl-1 pr-2.5 text-xs">
            {p.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.logo} alt="" className="h-5 w-5 rounded" />
            ) : null}
            {p.name}
          </span>
        ))}
      </dd>
    </div>
  );
}

/** UK streaming, free and rental options. TMDB requires JustWatch to be credited for this data. */
export default function WhereToWatch({ options }: { options: WatchOptions }) {
  const { stream, free, paid, link } = options;
  const nowhere = !stream.length && !free.length;
  return (
    <div>
      <h3 className="mb-2 text-sm text-muted">Where to watch in the UK</h3>
      {nowhere && (
        <p className="mb-2 text-sm">{paid.length ? "Not on a streaming service right now." : "Not available to stream, rent or buy right now."}</p>
      )}
      <dl className="space-y-2">
        {stream.length > 0 && <Services label="Stream" items={stream} />}
        {free.length > 0 && <Services label="Free" items={free} />}
        {paid.length > 0 && <Services label="Rent/buy" items={paid} />}
      </dl>
      <p className="mt-2 text-xs text-muted">
        {link && (
          <>
            <a href={link} target="_blank" rel="noreferrer" className="underline hover:text-accent">
              Links and prices
            </a>{" "}
            ·{" "}
          </>
        )}
        Data from JustWatch
      </p>
    </div>
  );
}
