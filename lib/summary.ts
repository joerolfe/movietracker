import { getDetails } from "./details";
import type { MediaType, PlotSummary } from "./types";

// Wikipedia's usual names for the section, best first.
const PLOT_HEADINGS = ["plot", "plot summary", "synopsis", "plot synopsis", "premise", "story", "storyline", "summary", "overview", "series overview", "season synopses", "season summaries", "segments", "episodes"];

/**
 * Wikimedia API call. Made from the browser (origin=* enables CORS) because Wikimedia
 * rate-limits by IP, and a hosted server shares its IP with many other sites.
 */
async function wiki<T>(host: string, params: Record<string, string>, retries = 2): Promise<T> {
  const query = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  const res = await fetch(`https://${host}/w/api.php?${query}`);
  if (res.status === 429 && retries > 0) {
    await new Promise((resolve) => setTimeout(resolve, 3000)); // the Retry-After Wikimedia sends
    return wiki(host, params, retries - 1);
  }
  if (!res.ok) throw new Error(`Wikipedia returned ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error("Wikipedia returned an error");
  return data as T;
}

/** The English Wikipedia article for a TMDB title, matched by id rather than by name. */
async function findArticle(type: MediaType, id: number): Promise<string | null> {
  let item = (await getDetails(type, id)).wikidataId;
  if (!item) {
    // Wikidata stores TMDB ids too: P4947 for films, P4983 for series.
    const found = await wiki<{ query?: { search?: { title: string }[] } }>("www.wikidata.org", {
      action: "query",
      list: "search",
      srsearch: `haswbstatement:${type === "movie" ? "P4947" : "P4983"}=${id}`,
      srlimit: "1",
    });
    item = found.query?.search?.[0]?.title;
  }
  if (!item) return null;
  const data = await wiki<{ entities?: Record<string, { sitelinks?: { enwiki?: { title: string } } }> }>("www.wikidata.org", {
    action: "wbgetentities",
    ids: item,
    props: "sitelinks",
    sitefilter: "enwiki",
  });
  return Object.values(data.entities ?? {})[0]?.sitelinks?.enwiki?.title ?? null;
}

// Subsections that sometimes sit inside a plot section but aren't plot.
const NOT_PLOT = /cast|character|theme|inspiration|interpretation|continuity|setting|catchphrase|music|product|format|timeline/i;

/** Pull the plot section, including its subsections, out of a plain-text article. */
function plotBlocks(article: string): PlotSummary["blocks"] {
  const sections = new Map<string, PlotSummary["blocks"]>();
  let current: PlotSummary["blocks"] | null = null;
  for (const raw of article.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const heading = line.match(/^(={2,6})\s*(.+?)\s*\1$/);
    if (heading?.[1].length === 2) {
      current = [];
      sections.set(heading[2].toLowerCase(), current);
    } else current?.push({ heading: !!heading, text: heading?.[2] ?? line });
  }
  for (const name of PLOT_HEADINGS) {
    // "Episodes" usually opens with scheduling notes; only its per-season write-ups are plot.
    let keep = name !== "episodes";
    const blocks = (sections.get(name) ?? [])
      .filter((b) => {
        if (b.heading) keep = !NOT_PLOT.test(b.text) && (name !== "episodes" || /^(season|series|part) /i.test(b.text));
        return keep;
      })
      // Drop subheadings left with nothing under them (their content was a table).
      .filter((b, i, all) => !b.heading || (all[i + 1] && !all[i + 1].heading));
    if (blocks.some((b) => !b.heading)) return blocks;
  }
  return [];
}

const cache = new Map<string, Promise<PlotSummary>>();

async function load(type: MediaType, id: number): Promise<PlotSummary> {
  const title = await findArticle(type, id);
  if (!title) return { blocks: [], url: null };
  const data = await wiki<{ query?: { pages?: { extract?: string }[] } }>("en.wikipedia.org", {
    action: "query",
    prop: "extracts",
    explaintext: "1",
    exsectionformat: "wiki",
    redirects: "1",
    titles: title,
  });
  return {
    blocks: plotBlocks(data.query?.pages?.[0]?.extract ?? ""),
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
  };
}

/** Full plot for a title, fetched once per page load. Rejects on failure; the next call tries again. */
export function getSummary(type: MediaType, id: number): Promise<PlotSummary> {
  const key = `${type}-${id}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = load(type, id);
    hit.catch(() => cache.delete(key));
    cache.set(key, hit);
  }
  return hit;
}
