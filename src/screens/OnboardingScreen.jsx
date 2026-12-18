import React from "react";
import { key } from "../utils";

// The bottom bar's hint, which nudges toward three picks.
function pickHint(count) {
  if (count === 0) return "Pick a few titles you love.";
  if (count < 3) return `Pick ${3 - count} more for better matches.`;
  return "Ready when you are.";
}

// Shows title search and collections for choosing favorites.
export default function OnboardingScreen({
  searchField,
  errorMessage,
  search,
  library,
  favorites,
  onRemoveFavorite,
  renderTitles,
  onFinish,
}) {
  // Below the search: results, a loading message, or the collections.
  let titleSelectionContent;
  if (search.query.trim().length >= 2) {
    titleSelectionContent = (
      <>
        <div className="collection-heading">
          <h2>Search results</h2>
          <span>{search.isBusy ? "Searching…" : "Tap to select"}</span>
        </div>
        {search.isBusy ? (
          <p className="inline-loading" role="status">
            Searching for titles…
          </p>
        ) : (
          renderTitles(search.results, "favorite", "row")
        )}
      </>
    );
  } else if (library.isBusy) {
    titleSelectionContent = (
      <p className="inline-loading" role="status">
        Loading title collections…
      </p>
    );
  } else {
    // Every collection is a row that scrolls sideways (trackpad, wheel, or swipe).
    titleSelectionContent = library.rows.map((row) => (
      <section className="title-row" key={row.title}>
        <div className="collection-heading">
          <h2>{row.title}</h2>
        </div>
        {renderTitles(row.items || [], "favorite", "row")}
      </section>
    ));
  }

  // Newest picks first, so the title just tapped is easy to undo.
  const newestFirst = favorites.slice().reverse();

  return (
    <section className="section onboarding">
      <div className="step-label">Step one of three</div>
      <h1>Pick movies you love.</h1>
      <p>
        Tap any titles you already love. You can come back and add more anytime.
      </p>
      {searchField}
      {errorMessage && (
        <p className="error" role="alert">
          {errorMessage}
        </p>
      )}
      {titleSelectionContent}
      <div className="sticky-next">
        <div className="picked-summary">
          {newestFirst.length > 0 && (
            <ul className="picked-thumbs" aria-label="Your picks">
              {newestFirst.map((title) => (
                <li key={key(title)}>
                  <button
                    type="button"
                    className="picked-thumb"
                    onClick={() => onRemoveFavorite(title)}
                    aria-label={`Remove ${title.title}`}
                    title={`Remove ${title.title}`}
                  >
                    {title.poster ? (
                      <img src={title.poster} alt="" />
                    ) : (
                      <span className="picked-thumb-name">{title.title}</span>
                    )}
                    <span className="picked-thumb-remove" aria-hidden="true">
                      ✕
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <span className="picked-text">
            <strong>{favorites.length}</strong> selected
            <small>{pickHint(favorites.length)}</small>
          </span>
        </div>
        <button
          className="primary"
          disabled={favorites.length === 0}
          onClick={onFinish}
        >
          Find my movies
        </button>
      </div>
    </section>
  );
}
