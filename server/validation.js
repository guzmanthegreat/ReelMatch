const { genreNames } = require("./genres");

// These are the only match labels the frontend expects.
const MATCH_CATEGORIES = [
  "Perfect Match",
  "Highly Likely",
  "Worth a Watch",
  "Unlikely Match",
  "Not for You",
];

const REACTIONS = ["love", "watch", "seen", "no"];

// Keeps text values short before they are used in prompts or responses.
function cleanText(value, maxLength = 150) {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

// Checks that a title has a supported type and a positive TMDB ID.
function isValidTitle(title) {
  return Boolean(
    title &&
      (title.type === "movie" || title.type === "tv") &&
      Number.isSafeInteger(title.id) &&
      title.id > 0,
  );
}

// An ID that keeps a movie separate from a show with the same TMDB number.
function itemKey(item) {
  return `${item.type}:${item.id}`;
}

// Normalizes title text so small case or spacing differences still match.
function normalizedTitle(item) {
  return (item.title || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

// Logs the full service error and sends a safer message to the browser.
function sendError(res, error, label) {
  const status = error.status || 502;
  console.error(`[ReelMatch] ${label}:`, error.status || "", error.message);
  const message =
    status === 503 ? error.message : `${label} temporarily unavailable.`;
  return res.status(status).json({ error: message });
}

// Converts TMDB movie and TV records into one shape for the frontend.
// TMDB calls movies `title` and TV shows `name`; both become `title` here.
function tmdbMovie(raw, type = raw.media_type) {
  const releaseDate = raw.release_date || raw.first_air_date || "";
  return {
    id: raw.id,
    type,
    title: raw.title || raw.name || "",
    year: releaseDate.slice(0, 4),
    releaseDate,
    poster: raw.poster_path
      ? `https://image.tmdb.org/t/p/w342${raw.poster_path}`
      : null,
    overview: cleanText(raw.overview, 450),
    genres: genreNames(raw, type),
    originalLanguage: cleanText(raw.original_language, 8),
    popularity: raw.popularity || 0,
    voteCount: raw.vote_count || 0,
    rating: raw.vote_average || 0,
  };
}

// Keeps only the title fields that recommendations and prompts use.
function tasteTitle(item) {
  const genres = (Array.isArray(item.genres) ? item.genres : [])
    .map((genre) => cleanText(genre, 30))
    .filter(Boolean)
    .slice(0, 6);
  return {
    id: item.id,
    type: item.type,
    title: cleanText(item.title, 120),
    year: cleanText(String(item.year || ""), 4),
    genres,
  };
}

// Checks browser-provided taste data and keeps only supported values.
// Returns null when there is no valid list of 1 to 30 favorites.
function validateTaste(body) {
  const favorites = body && body.favorites;
  if (
    !Array.isArray(favorites) ||
    favorites.length < 1 ||
    favorites.length > 30 ||
    !favorites.every(isValidTitle)
  ) {
    return null;
  }

  // Ignore unsupported reactions and limit how many are processed.
  const feedback = (Array.isArray(body.feedback) ? body.feedback : [])
    .slice(0, 150)
    .filter((item) => isValidTitle(item) && REACTIONS.includes(item.value))
    .map((item) => ({ ...tasteTitle(item), value: item.value }));

  const preferences =
    body.preferences && typeof body.preferences === "object"
      ? body.preferences
      : {};

  return {
    favorites: favorites.map(tasteTitle),
    feedback,
    preferences: {
      mood: cleanText(preferences.mood),
      pace: cleanText(preferences.pace),
      format: cleanText(preferences.format),
    },
  };
}

module.exports = {
  cleanText,
  isValidTitle,
  itemKey,
  normalizedTitle,
  sendError,
  tmdbMovie,
  validateTaste,
  MATCH_CATEGORIES,
};
