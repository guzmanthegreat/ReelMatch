import React from "react";
import { Poster } from "../components/Poster";
import { Reactions } from "../components/Reactions";
import { categoryClass } from "../utils";

// Shows a selected title's analysis first, with search below to check another title.
export default function MatchScreen({
  searchField,
  errorMessage,
  search,
  match,
  tasteStore,
  renderTitles,
  backLabel,
  onBack,
}) {
  const { title, analysis, isBusy } = match;

  const errorContent = errorMessage && (
    <p className="error" role="alert">
      {errorMessage}
    </p>
  );

  let searchResultsContent = null;
  if (search.query.trim().length >= 2) {
    searchResultsContent = search.isBusy ? (
      <p className="inline-loading" role="status">
        Searching for titles…
      </p>
    ) : (
      renderTitles(search.results, "check", "row")
    );
  }

  // Without a selected title, the page is a plain search page.
  if (!title) {
    return (
      <section className="section">
        <h1>Find a movie.</h1>
        <p>Search any title to see how it fits your taste.</p>
        {searchField}
        {errorContent}
        {searchResultsContent}
      </section>
    );
  }

  const isFavorite = tasteStore.isFavorite(title);

  let analysisContent = null;
  if (isBusy && !analysis?.reason) {
    analysisContent = (
      <p className="analysis-waiting" role="status">
        Checking how it fits your taste…
      </p>
    );
  } else if (analysis) {
    analysisContent = (
      <>
        <p
          className={`category-badge analysis-category ${categoryClass(analysis.category)}`}
        >
          {analysis.category || "Reading the vibe…"}
        </p>
        <div className="chat-bubble">
          <span className="chat-avatar">rm</span>
          <p>
            {analysis.reason || "Checking how it fits your taste…"}
            {isBusy && <span className="typing-cursor" />}
          </p>
        </div>
      </>
    );
  }

  return (
    <section className="section match-page">
      <button className="back-link" onClick={onBack}>
        {backLabel}
      </button>
      <div className="selected-title">
        <Poster x={title} />
        <div>
          <div className="eyebrow">Your match</div>
          <h1>
            {title.title} <span className="muted">{title.year}</span>
          </h1>
          {analysisContent}
          <div className="detail-actions">
            <button
              className={isFavorite ? "secondary active-control" : "secondary"}
              aria-pressed={isFavorite}
              onClick={() => tasteStore.toggleFavorite(title)}
            >
              {isFavorite ? "In your favorites" : "Add to favorites"}
            </button>
            <Reactions
              title={title}
              current={tasteStore.getReaction(title)}
              onReact={tasteStore.toggleFeedback}
            />
          </div>
        </div>
      </div>
      {errorContent}
      <div className="check-another">
        <h2 className="collection-title">Check another title</h2>
        {searchField}
        {searchResultsContent}
      </div>
    </section>
  );
}
