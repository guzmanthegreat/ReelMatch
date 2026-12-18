// A unique ID, so a movie and a TV show with the same TMDB number stay separate.
export function key(item) {
  return `${item.type}:${item.id}`;
}

// The CSS class that colors a match category, e.g. "category-perfect-match".
export function categoryClass(category) {
  return `category-${(category || "").toLowerCase().replace(/ /g, "-")}`;
}
