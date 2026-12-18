import React from "react";
import { Poster } from "../components/Poster";
import { PreferenceQuestions } from "../components/PreferenceQuestions";
import { key } from "../utils";

const REACTION_GROUPS = [
  { value: "love", label: "Loved it" },
  { value: "watch", label: "Want to watch" },
  { value: "seen", label: "Already seen" },
  { value: "no", label: "Not for me" },
];

// Shows saved favorites, reactions, preferences, and discovery history.
export default function TasteScreen({
  tasteStore,
  questions,
  renderTitles,
  onOpen,
  onAddFavorites,
}) {
  const { taste } = tasteStore;
  const feedbackTitles = Object.values(taste.feedback);

  // A section for each kind of reaction that has saved titles.
  const reactionGroups = REACTION_GROUPS.map((group) => {
    const titles = feedbackTitles.filter((title) => title.value === group.value);
    if (titles.length === 0) return null;
    return (
      <section className="taste-group" key={group.value}>
        <h2 className="collection-title">
          {group.label} <span className="muted">({titles.length})</span>
        </h2>
        <div className="taste-list">
          {titles.map((title) => (
            <div className="taste-row" key={key(title)}>
              <button
                className="taste-poster"
                onClick={() => onOpen(title)}
                aria-label={`Check ${title.title}`}
              >
                <Poster x={title} />
              </button>
              <div className="taste-row-info">
                <strong>{title.title}</strong>
                <span className="muted">
                  {title.year || "Unknown year"}, {title.type === "tv" ? "TV" : "Movie"}
                </span>
              </div>
              <button
                className="small-button"
                onClick={() => tasteStore.toggleFeedback(title, group.value)}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      </section>
    );
  });

  const hasFavorites = taste.favorites.length > 0;

  // Clears discovery history only after the user confirms.
  function clearHistory() {
    if (
      window.confirm(
        "Clear recommendation history? Your favorites and reactions will stay saved.",
      )
    ) {
      tasteStore.clearHistory();
    }
  }

  return (
    <section className="section taste-page">
      <h1>My taste.</h1>
      <p>Your favorites, reactions, and preferences in one place.</p>

      <section className="taste-group">
        <div className="collection-heading">
          <h2>Favorites</h2>
          {hasFavorites && (
            <button className="secondary" onClick={onAddFavorites}>
              Add favorites
            </button>
          )}
        </div>
        {hasFavorites ? (
          <>
            <p className="muted taste-hint">Select a poster to remove it.</p>
            {renderTitles(taste.favorites, "favorite")}
          </>
        ) : (
          <div className="empty">
            <p>Start your collection.</p>
            Pick a few titles you love and ReelMatch will learn your taste.
            <div>
              <button className="primary" onClick={onAddFavorites}>
                Pick favorites
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="taste-group">
        <div className="collection-heading">
          <h2>Your preferences</h2>
        </div>
        <PreferenceQuestions
          questions={questions}
          preferences={taste.preferences}
          onChoose={tasteStore.updatePreference}
        />
      </section>

      {reactionGroups}

      {taste.history.length > 0 && (
        <p className="history-note">
          ReelMatch remembers {taste.history.length} recently recommended
          titles so it doesn’t repeat them.
          <button className="small-button" onClick={clearHistory}>
            Clear history
          </button>
        </p>
      )}
    </section>
  );
}
