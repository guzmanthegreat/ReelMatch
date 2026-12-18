import React from "react";

// Collects unique titles that have poster art from the discovery collections.
function collectPosterTitles(libraryRows) {
  const titles = [];
  const seen = new Set();
  for (const row of libraryRows) {
    if (!Array.isArray(row.items)) continue;
    for (const title of row.items) {
      const id = `${title.type}:${title.id}`;
      if (seen.has(id) || !title.poster) continue;
      seen.add(id);
      titles.push(title);
    }
  }
  return titles;
}

// Splits titles into columns, cycling through them so every column is full.
function splitIntoColumns(titles, columnCount, perColumn) {
  if (titles.length === 0) return [];
  return Array.from({ length: columnCount }, (_, column) =>
    Array.from(
      { length: perColumn },
      (_, row) => titles[(column * perColumn + row) % titles.length],
    ),
  );
}

// Background made of real posters in tilted columns drifting up and down.
function PosterWall({ titles }) {
  const columns = splitIntoColumns(titles, 8, 6);
  return (
    <div className="poster-wall" aria-hidden="true">
      {columns.map((column, columnIndex) => (
        <div
          className="poster-wall-column"
          key={columnIndex}
          style={{ animationDuration: `${80 + (columnIndex % 3) * 14}s` }}
        >
          {/* The column is rendered twice so the loop has no visible seam. */}
          {[...column, ...column].map((title, index) => (
            <img
              key={`${title.type}:${title.id}-${index}`}
              src={title.poster}
              alt=""
              loading="lazy"
            />
          ))}
        </div>
      ))}
    </div>
  );
}

// Shows the welcome screen and starts onboarding.
export default function WelcomeScreen({ libraryRows, onStart }) {
  const titles = collectPosterTitles(libraryRows);

  return (
    <section className="hero">
      {titles.length > 0 && <PosterWall titles={titles} />}
      <div className="hero-content">
        <h1>Movie night, solved.</h1>
        <p>
          Name a few films you love. ReelMatch finds the ones you’ll love next,
          and tells you why.
        </p>
        <button className="primary hero-button" onClick={onStart}>
          Get started
        </button>
      </div>
    </section>
  );
}
