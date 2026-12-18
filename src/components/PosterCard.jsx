import React from "react";
import { categoryClass, key } from "../utils";
import { Poster } from "./Poster";
import { Reactions } from "./Reactions";

// One title card, used in rows and grids.
// mode "favorite" toggles a pick; "check" and "feedback" open match details.
// In "feedback" mode the card also shows quick reactions under the title.
export function PosterCard({ item, mode, isPicked, onOpen, reaction, onReact }) {
  const isFavoriteMode = mode === "favorite";
  const openLabel = isFavoriteMode
    ? `${isPicked ? "Remove" : "Select"} ${item.title}`
    : `See match details for ${item.title}`;

  let posterBadge = null;
  if (isFavoriteMode) {
    posterBadge = <span className="poster-check">{isPicked ? "✓" : "+"}</span>;
  } else if (item.category) {
    posterBadge = (
      <span className={`poster-match ${categoryClass(item.category)}`}>
        {item.category}
      </span>
    );
  }

  return (
    <article className={isFavoriteMode && isPicked ? "poster-card is-picked" : "poster-card"}>
      <button
        className="poster-open"
        onClick={() => onOpen(item)}
        aria-label={openLabel}
        aria-pressed={isFavoriteMode ? Boolean(isPicked) : undefined}
      >
        <Poster x={item} />
        {posterBadge}
      </button>
      <div className="card-details">
        <strong title={item.title}>{item.title}</strong>
        <span>{item.year || (item.type === "tv" ? "TV" : "Movie")}</span>
      </div>
      {mode === "feedback" && onReact && (
        <Reactions title={item} current={reaction} onReact={onReact} compact />
      )}
    </article>
  );
}

// A list of title cards: a wrapping grid, or a row that scrolls sideways.
export function TitleList({
  items,
  mode,
  layout = "grid",
  isFavorite,
  onToggleFavorite,
  onOpen,
  getReaction,
  onReact,
}) {
  // Drop repeated titles so each card has a unique key.
  const uniqueItems = [...new Map(items.map((item) => [key(item), item])).values()];

  return (
    <div className={layout === "row" ? "poster-row" : "poster-wall-grid"}>
      {uniqueItems.map((item) => (
        <PosterCard
          key={key(item)}
          item={item}
          mode={mode}
          isPicked={mode === "favorite" && isFavorite(item)}
          onOpen={mode === "favorite" ? onToggleFavorite : onOpen}
          reaction={getReaction?.(item)}
          onReact={onReact}
        />
      ))}
    </div>
  );
}

// Grey poster-shaped placeholders shown while titles load.
export function PosterSkeletons({ count = 5 }) {
  return (
    <div className="poster-wall-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div className="poster-card is-skeleton" key={index}>
          <div className="skeleton-poster" />
          <div className="skeleton-line" />
          <div className="skeleton-line is-short" />
        </div>
      ))}
    </div>
  );
}
