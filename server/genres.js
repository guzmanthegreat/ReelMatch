// TMDB lists only genre ID numbers in search and recommendation results.
// These tables turn those numbers into names the AI (and people) can read.
const MOVIE_GENRES = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Science Fiction",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
};

const TV_GENRES = {
  10759: "Action & Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  10762: "Kids",
  9648: "Mystery",
  10763: "News",
  10764: "Reality",
  10765: "Sci-Fi & Fantasy",
  10766: "Soap",
  10767: "Talk",
  10768: "War & Politics",
  37: "Western",
};

// Returns genre names for a TMDB record, whether it lists names or only IDs.
function genreNames(raw, type) {
  if (Array.isArray(raw.genres)) {
    return raw.genres
      .map((genre) => genre && genre.name)
      .filter((name) => typeof name === "string");
  }
  if (!Array.isArray(raw.genre_ids)) {
    return [];
  }
  const table = type === "tv" ? TV_GENRES : MOVIE_GENRES;
  return raw.genre_ids.map((id) => table[id]).filter(Boolean);
}

module.exports = { genreNames };
