import { promisify } from "node:util";
import { gunzip } from "node:zlib";

// IMDb's official ratings file for personal, non-commercial use: every title, refreshed daily.
// https://developer.imdb.com/non-commercial-datasets/
const RATINGS_URL = "https://datasets.imdbws.com/title.ratings.tsv.gz";
const DAY = 24 * 60 * 60 * 1000;
const TIMEOUT = 8000;

let file: { at: number; data: Promise<Buffer> } | null = null;

/** The whole file, unzipped (~30 MB) and kept in server memory for a day. */
function ratingsFile(): Promise<Buffer> {
  if (!file || Date.now() - file.at > DAY) {
    const data = (async () => {
      // Too big for Next's data cache, hence no-store and the in-memory copy.
      const res = await fetch(RATINGS_URL, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) });
      if (!res.ok) throw new Error(`IMDb returned ${res.status}`);
      return promisify(gunzip)(Buffer.from(await res.arrayBuffer()));
    })();
    const current = { at: Date.now(), data };
    file = current;
    data.catch(() => {
      if (file === current) file = null; // try again next time
    });
  }
  return file.data;
}

/** Start the download early, so it overlaps with other requests. */
export function warmImdb(): void {
  ratingsFile().catch(() => {});
}

/** A title's IMDb rating out of 10. Null when IMDb has none; throws when the file can't be loaded. */
export async function imdbRating(imdbId: string | null | undefined): Promise<number | null> {
  if (!imdbId || !/^tt\d+$/.test(imdbId)) return null;
  const data = await ratingsFile();
  const start = data.indexOf(`\n${imdbId}\t`); // rows are "tt0371746\t7.9\t1234567"
  if (start < 0) return null;
  const end = data.indexOf("\n", start + 1);
  const rating = Number(data.toString("latin1", start + 1, end < 0 ? undefined : end).split("\t")[1]);
  return rating > 0 ? rating : null;
}
