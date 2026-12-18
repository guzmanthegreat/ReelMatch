import React from "react";
import { Poster } from "../components/Poster";
import { Reactions } from "../components/Reactions";
import { PosterSkeletons } from "../components/PosterCard";
import { categoryClass } from "../utils";

// The single strongest recommendation, shown large above the rest.
function TopPick({ title, onOpen, reaction, onReact }) {
  const yearLabel = title.year || (title.type === "tv" ? "TV show" : "Movie");

  return (
    <section className="top-pick" aria-labelledby="top-pick-title">
      <button
        className="top-pick-poster"
        onClick={() => onOpen(title)}
        aria-label={`See why ${title.title} fits your taste`}
      >
        <Poster x={title} />
      </button>
      <div className="top-pick-copy">
        <p className="eyebrow">Tonight’s top pick</p>
        <h2 id="top-pick-title">
          {title.title} <span className="muted">{yearLabel}</span>
        </h2>
        {title.category && (
          <p
            className={`category-badge analysis-category ${categoryClass(title.category)}`}
          >
            {title.category}
          </p>
        )}
        {title.reason && <p className="top-pick-reason">{title.reason}</p>}
        <div className="top-pick-actions">
          <button className="primary" onClick={() => onOpen(title)}>
            See why it fits
          </button>
        </div>
      </div>
      <div className="top-pick-reactions">
        <Reactions title={title} current={reaction} onReact={onReact} />
      </div>
    </section>
  );
}

// Shows personalized recommendations and lets the user request another batch.
export default function DiscoverScreen({
  rows,
  isBusy,
  errorMessage,
  onRefresh,
  onAddFavorites,
  onSearch,
  onOpen,
  getReaction,
  onReact,
  renderTitles,
}) {
  // The first title of the first row is the top pick; the rest fill the grids.
  const topPick = rows[0]?.items?.[0] || null;
  const sections = rows.map((row, rowIndex) => {
    const items = rowIndex === 0 ? row.items.slice(1) : row.items;
    if (items.length === 0) return null;
    return (
      <section className="title-row" key={row.title}>
        <div className="collection-heading">
          <h2>{rowIndex === 0 ? "More top matches" : row.title}</h2>
          <span>Ranked for your taste</span>
        </div>
        {renderTitles(items, "feedback")}
      </section>
    );
  });

  let recommendationContent;
  if (isBusy) {
    recommendationContent = (
      <div className="discover-loading" role="status">
        <span className="sr-only">Finding your movies…</span>
        <div className="top-pick is-skeleton" aria-hidden="true">
          <div className="skeleton-poster" />
          <div className="top-pick-copy">
            <div className="skeleton-line is-short" />
            <div className="skeleton-line is-title" />
            <div className="skeleton-line is-medium" />
          </div>
        </div>
        <PosterSkeletons count={5} />
      </div>
    );
  } else if (topPick) {
    recommendationContent = (
      <>
        <TopPick
          title={topPick}
          onOpen={onOpen}
          reaction={getReaction(topPick)}
          onReact={onReact}
        />
        {sections}
      </>
    );
  } else {
    recommendationContent = (
      <div className="empty">
        <p>Your next movie is one click away.</p>
        <button className="primary" onClick={onRefresh}>
          Find movies
        </button>
      </div>
    );
  }

  return (
    <section className="section discover">
      <div className="section-top">
        <div>
          <div className="step-label">Step three of three</div>
          <h1>Your next favorite.</h1>
        </div>
        <div className="section-actions">
          <button className="secondary" onClick={onAddFavorites}>
            Add more favorites
          </button>
          <button className="primary" disabled={isBusy} onClick={onRefresh}>
            {isBusy ? "Finding…" : "New picks"}
          </button>
        </div>
      </div>
      {errorMessage && (
        <p className="error" role="alert">
          {errorMessage}
        </p>
      )}
      {recommendationContent}
      <div className="discover-bottom">
        <button className="secondary" onClick={onSearch}>
          Search any title
        </button>
      </div>
    </section>
  );
}
