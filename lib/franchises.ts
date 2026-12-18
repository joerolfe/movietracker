export interface FranchiseRule {
  group: string;
  companies?: RegExp[];
  collections?: RegExp[];
  keywords?: RegExp[];
  /** Skip the company match when the collection matches (e.g. Lucasfilm also makes Indiana Jones). */
  unlessCollection?: RegExp;
}

// Add a line here to auto-detect another franchise.
export const FRANCHISES: FranchiseRule[] = [
  {
    group: "Marvel",
    companies: [/^marvel (studios|entertainment)$/i],
    keywords: [/^marvel cinematic universe/i],
  },
  {
    group: "Star Wars",
    companies: [/^lucasfilm/i],
    collections: [/star wars/i],
    keywords: [/^star wars$/i],
    unlessCollection: /indiana jones/i,
  },
  {
    group: "DC",
    collections: [/^joker collection$/i], // TMDB doesn't credit DC on Folie à Deux
    companies: [/^dc (entertainment|studios|films|comics)$/i],
    keywords: [/^dc extended universe$/i, /^dc comics$/i],
  },
  {
    group: "Harry Potter",
    collections: [/harry potter|wizarding world|fantastic beasts/i],
    keywords: [/^harry potter$/i],
  },
  {
    group: "Lord of the Rings",
    collections: [/lord of the rings|the hobbit/i],
    keywords: [/^middle-earth/i],
  },
];

export interface FranchiseFacts {
  companies: string[];
  collection: string | null;
  keywords: string[];
}

export function detectGroups(facts: FranchiseFacts): string[] {
  const any = (res: RegExp[] | undefined, values: string[]) =>
    !!res && values.some((v) => res.some((re) => re.test(v)));
  const collection = facts.collection ? [facts.collection] : [];

  return FRANCHISES.filter((rule) => {
    const blocked = rule.unlessCollection && collection.some((c) => rule.unlessCollection!.test(c));
    return (
      (!blocked && any(rule.companies, facts.companies)) ||
      any(rule.collections, collection) ||
      any(rule.keywords, facts.keywords)
    );
  }).map((r) => r.group);
}

/** Films and series tracked on the Insights tab. Sources are combined; TMDB ids throughout. */
export interface FilmList {
  id: string;
  name: string;
  /** Always shown, in this order. The rest only appear once a film in `group` is rated. */
  featured?: boolean;
  group?: string;
  collections?: number[];
  films?: number[]; // single films no collection includes
  director?: number; // person id; features they directed, not ones they only produced
  discover?: Record<string, string>; // /discover/movie filters
  onlyTitles?: RegExp; // keep only these discover results
  exclude?: number[];
  art?: number; // film whose picture represents it; otherwise the best known one
  /** TV series, counted separately from films. Live action only; no documentaries or promo shorts. */
  series?: {
    ids?: number[];
    discover?: Record<string, string>; // /discover/tv filters
    exclude?: number[];
  };
}

/** TMDB collections never shown as a franchise of their own. */
export const HIDDEN_COLLECTIONS = [987044]; // Joker

// Add a line here to track another franchise.
export const FILM_LISTS: FilmList[] = [
  // Main series, Wolverine, Deadpool, and The New Mutants.
  {
    id: "x-men",
    name: "X-Men",
    featured: true,
    collections: [748, 453993, 448150],
    films: [340102],
    art: 127585, // Days of Future Past; the best known is Deadpool
    series: { ids: [67195, 69629] }, // Legion, The Gifted
  },
  {
    // The collection is only the nine episodes; Lucasfilm's list adds Rogue One, Solo and so on.
    id: "star-wars",
    name: "Star Wars",
    featured: true,
    collections: [10],
    discover: { with_companies: "1", without_genres: "99,10770" },
    onlyTitles: /star wars|mandalorian/i,
    // Excluded: Young Indiana Jones and Willow, also made by Lucasfilm.
    series: { discover: { with_companies: "1", without_genres: "16,99", "vote_count.gte": "100" }, exclude: [661, 111837] },
  },
  {
    // 180547 = MCU keyword, 420 = Marvel Studios; animation and documentaries left out.
    id: "mcu",
    name: "MCU",
    featured: true,
    discover: { with_keywords: "180547", with_companies: "420", without_genres: "16,99,10770" },
    // Excluded: the Slingshot web shorts.
    series: {
      discover: { with_keywords: "180547", without_genres: "16,99", "vote_count.gte": "100" },
      exclude: [69088],
    },
  },
  {
    // Tobey Maguire, Andrew Garfield, Tom Holland, Spider-Verse, and the 1970s films.
    id: "spider-man",
    name: "Spider-Man",
    featured: true,
    collections: [556, 125574, 531241, 573436, 225941],
    series: { ids: [4552, 2640, 220102] }, // the 1978 American and Japanese series, Spider-Noir
  },
  { id: "fast-and-furious", name: "Fast & Furious", featured: true, collections: [9485], art: 51497 },
  { id: "nolan", name: "Christopher Nolan films", featured: true, director: 525, art: 27205 },
  { id: "jurassic-park", name: "Jurassic Park", featured: true, collections: [328] },
  { id: "hunger-games", name: "The Hunger Games", featured: true, collections: [131635, 1701563] },
  {
    // Excluded: RED, RED 2 (DC-owned, not DC) and the Donner cut of Superman II.
    id: "dc",
    name: "DC (live action since 2005)",
    group: "DC",
    films: [889737], // Joker: Folie à Deux, which TMDB doesn't credit to DC
    discover: { with_companies: "128064|9993|184898|429", without_genres: "16,99,10770", "vote_count.gte": "150" },
    exclude: [39514, 146216, 624479],
    series: { discover: { with_companies: "128064|9993|184898|429", without_genres: "16,99", "vote_count.gte": "100" } },
  },
  { id: "wizarding-world", name: "Wizarding World", group: "Harry Potter", collections: [1241, 435259], series: { ids: [224377] } },
  { id: "middle-earth", name: "Middle-earth", group: "Lord of the Rings", collections: [119, 121938], series: { ids: [84773] } },
];
