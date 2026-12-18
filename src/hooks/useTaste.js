import { useEffect, useState } from "react";
import { key } from "../utils";

// These keys identify the user's saved taste and current browser session.
const TASTE_STORAGE_KEY = "reelmatch:taste";
const SESSION_STARTED_KEY = "reelmatch:session-started";
const HISTORY_LIMIT = 250;

function emptyTaste() {
  return { favorites: [], feedback: {}, history: [], preferences: {} };
}

// Loads saved taste from browser storage, or starts fresh.
function loadTaste() {
  try {
    if (!sessionStorage.getItem(SESSION_STARTED_KEY)) {
      // Each new browser session starts without the taste of an earlier one.
      sessionStorage.setItem(SESSION_STARTED_KEY, "1");
      localStorage.removeItem(TASTE_STORAGE_KEY);
    }
    const saved = JSON.parse(localStorage.getItem(TASTE_STORAGE_KEY));
    // Fill in any field an older saved version is missing.
    return { ...emptyTaste(), ...saved };
  } catch {
    // Browser settings can block storage; start fresh if so.
    return emptyTaste();
  }
}

// Keeps only the title fields the server uses, so requests stay small.
function tasteTitle(title) {
  const { id, type, year, genres } = title;
  return { id, type, title: title.title, year, genres };
}

// The viewer's favorites, reactions, preferences, and recommendation history,
// saved in the browser after every change.
export function useTaste() {
  const [taste, setTaste] = useState(loadTaste);

  useEffect(() => {
    localStorage.setItem(TASTE_STORAGE_KEY, JSON.stringify(taste));
  }, [taste]);

  return {
    taste,

    isFavorite(title) {
      return taste.favorites.some((favorite) => key(favorite) === key(title));
    },

    getReaction(title) {
      return taste.feedback[key(title)]?.value;
    },

    // Adds a title to favorites, or removes it if it is already there.
    toggleFavorite(title) {
      setTaste((current) => {
        const others = current.favorites.filter((item) => key(item) !== key(title));
        const wasFavorite = others.length < current.favorites.length;
        return { ...current, favorites: wasFavorite ? others : [...others, title] };
      });
    },

    // Saves a reaction, or removes it when the same reaction is chosen again.
    toggleFeedback(title, reaction) {
      setTaste((current) => {
        const feedback = { ...current.feedback };
        if (feedback[key(title)]?.value === reaction) {
          delete feedback[key(title)];
        } else {
          feedback[key(title)] = { ...title, value: reaction };
        }
        return { ...current, feedback };
      });
    },

    updatePreference(id, value) {
      setTaste((current) => ({
        ...current,
        preferences: { ...current.preferences, [id]: value },
      }));
    },

    // Remembers recommended titles (newest last) so later batches avoid them.
    rememberRecommended(titleIds) {
      setTaste((current) => {
        const batch = new Set(titleIds);
        const history = current.history
          .filter((id) => !batch.has(id))
          .concat(titleIds)
          .slice(-HISTORY_LIMIT);
        return { ...current, history };
      });
    },

    clearHistory() {
      setTaste((current) => ({ ...current, history: [] }));
    },

    // The taste data sent with recommendation and match requests.
    payload() {
      return {
        favorites: taste.favorites.map(tasteTitle),
        feedback: Object.values(taste.feedback).map((item) => ({
          ...tasteTitle(item),
          value: item.value,
        })),
        preferences: taste.preferences,
      };
    },
  };
}
