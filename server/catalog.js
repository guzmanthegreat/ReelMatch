// Title search and the browsable collections shown while picking favorites.

const { tmdbMovie, itemKey } = require("./validation");

const MAX_SEARCH_RESULTS = 24;
const ROW_SIZE = 12;

// Each entry becomes one collection on the onboarding page.
const DISCOVERY_ROWS = [
  ["Popular Movies", "movie", {}],
  ["Popular TV Shows", "tv", {}],
  ["Action & Adventure", "movie", { with_genres: "28,12" }],
  ["Comedy", "movie", { with_genres: "35" }],
  ["Drama", "movie", { with_genres: "18" }],
  ["Science Fiction", "movie", { with_genres: "878" }],
  ["Horror & Thriller", "movie", { with_genres: "27,53" }],
  ["Romance", "movie", { with_genres: "10749" }],
  ["Animation & Family", "movie", { with_genres: "16,10751" }],
  [
    "Critically Loved TV",
    "tv",
    { sort_by: "vote_average.desc", "vote_count.gte": "250" },
  ],
];

// Lowercases and strips punctuation, so "Spider-Man" matches "spider man".
function normalizeSearchText(value) {
  return String(value || "")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// 0 for an exact title match, 1 when a title starts with the query, else 2.
function searchScore(item, normalizedQuery) {
  const names = [item.title, item.name, item.original_title, item.original_name]
    .map(normalizeSearchText);
  if (names.includes(normalizedQuery)) return 0;
  if (names.some((name) => name.startsWith(normalizedQuery))) return 1;
  return 2;
}

// Searches movies and TV, with exact title matches first, then popularity.
async function searchTitles(tmdb, query) {
  const raw = await tmdb("search/multi", {
    query,
    include_adult: "false",
    language: "en-US",
    page: 1,
  });
  const normalizedQuery = normalizeSearchText(query);

  const ranked = (raw.results || [])
    .filter(
      (item) =>
        (item.media_type === "movie" || item.media_type === "tv") &&
        item.poster_path,
    )
    .sort(
      (first, second) =>
        searchScore(first, normalizedQuery) - searchScore(second, normalizedQuery) ||
        (second.popularity || 0) - (first.popularity || 0),
    );

  // Convert to the app's title shape, skipping repeats and nameless results.
  const results = new Map();
  for (const item of ranked) {
    const title = tmdbMovie(item, item.media_type);
    if (title.title && !results.has(itemKey(title))) {
      results.set(itemKey(title), title);
    }
    if (results.size === MAX_SEARCH_RESULTS) break;
  }
  return Array.from(results.values());
}

// Loads every collection at once, each with up to 12 titles that have posters.
function loadDiscoveryRows(tmdb) {
  return Promise.all(
    DISCOVERY_ROWS.map(async ([title, type, filters]) => {
      const raw = await tmdb(`discover/${type}`, {
        sort_by: "popularity.desc",
        ...filters,
        language: "en-US",
        include_adult: "false",
      });
      const items = (raw.results || [])
        .filter((item) => item.poster_path)
        .slice(0, ROW_SIZE)
        .map((item) => tmdbMovie(item, type));
      return { title, items };
    }),
  );
}

module.exports = { loadDiscoveryRows, normalizeSearchText, searchTitles };
