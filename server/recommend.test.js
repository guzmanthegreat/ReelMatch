const assert = require("node:assert/strict");
const test = require("node:test");

const recommend = require("./recommend.js");
const ai = require("./ai.js");

const TODAY = "2026-06-01";

// A raw TMDB recommendation result with sensible defaults.
function rawTitle(id, name, extra) {
  return {
    id,
    title: name,
    poster_path: `/${id}.jpg`,
    release_date: "2015-01-01",
    vote_average: 7,
    vote_count: 500,
    genre_ids: [878],
    original_language: "en",
    overview: `${name} overview`,
    ...extra,
  };
}

function tasteWith(extra) {
  return {
    favorites: [
      { id: 1, type: "movie", title: "Old Favorite", year: "1999", genres: [] },
      { id: 2, type: "movie", title: "New Favorite", year: "2024", genres: ["Drama"] },
    ],
    feedback: [],
    preferences: { mood: "", pace: "", format: "" },
    ...extra,
  };
}

test("describeTaste lists newest favorites first and skips neutral answers", () => {
  const text = recommend.describeTaste(
    tasteWith({
      feedback: [{ id: 9, type: "tv", title: "Bad Show", year: "2020", genres: [], value: "no" }],
      preferences: { mood: "Feel-good", pace: "No preference", format: "Movies and TV" },
    }),
  );

  assert.ok(text.indexOf("New Favorite") < text.indexOf("Old Favorite"));
  assert.match(text, /Not for me:\n- Bad Show \(2020, TV series\)/);
  assert.match(text, /Mood tonight: Feel-good/);
  assert.doesNotMatch(text, /Pacing|Format/);
});

test("chooseSeeds prefers newest favorites, then loved titles", () => {
  const seeds = recommend.chooseSeeds(
    tasteWith({
      feedback: [{ id: 5, type: "movie", title: "Loved One", value: "love" }],
    }),
  );
  assert.deepEqual(
    seeds.map((seed) => seed.title),
    ["New Favorite", "Old Favorite", "Loved One"],
  );
});

test("buildCandidatePool merges sources, filters, and ranks multi-source titles first", () => {
  const taste = tasteWith({
    feedback: [{ id: 30, type: "movie", title: "Seen It", value: "seen" }],
  });
  const seedA = { id: 1, type: "movie", title: "Old Favorite" };
  const seedB = { id: 2, type: "movie", title: "New Favorite" };
  const pool = recommend.buildCandidatePool(
    [
      {
        seed: seedA,
        type: "movie",
        results: [
          rawTitle(10, "Shared Pick", { vote_average: 6.5 }),
          rawTitle(11, "Acclaimed Single", { vote_average: 8.5, vote_count: 20000 }),
          rawTitle(2, "New Favorite"),
          rawTitle(30, "Seen It"),
          rawTitle(31, "Too Few Votes", { vote_count: 5 }),
          rawTitle(32, "Unreleased", { release_date: "2027-01-01" }),
          rawTitle(33, "No Poster", { poster_path: null }),
        ],
      },
      { seed: seedB, type: "movie", results: [rawTitle(10, "Shared Pick")] },
    ],
    taste,
    [],
    TODAY,
  );

  assert.deepEqual(
    pool.map((candidate) => candidate.title),
    ["Shared Pick", "Acclaimed Single"],
  );
  assert.deepEqual(pool[0].seeds, ["Old Favorite", "New Favorite"]);
  assert.deepEqual(pool[0].genres, ["Science Fiction"]);
});

test("buildCandidatePool honors a format answer and skips recent picks when enough remain", () => {
  const movies = [];
  const shows = [];
  for (let id = 100; id < 125; id += 1) {
    movies.push(rawTitle(id, `Movie ${id}`));
    shows.push(rawTitle(id, `Show ${id}`, { name: `Show ${id}`, title: undefined }));
  }
  const seed = { id: 1, type: "movie", title: "Old Favorite" };
  const tvSeed = { id: 3, type: "tv", title: "A Show" };
  const pool = recommend.buildCandidatePool(
    [
      { seed, type: "movie", results: movies },
      { seed: tvSeed, type: "tv", results: shows },
    ],
    tasteWith({ preferences: { mood: "", pace: "", format: "TV shows" } }),
    ["tv:100", "tv:101"],
    TODAY,
  );

  assert.ok(pool.every((candidate) => candidate.type === "tv"));
  assert.ok(!pool.some((candidate) => candidate.id === 100 || candidate.id === 101));
});

test("describeCandidate gives the AI one compact, informative line", () => {
  const line = recommend.describeCandidate({
    id: 329865,
    type: "movie",
    title: "Arrival",
    year: "2016",
    genres: ["Science Fiction", "Drama"],
    originalLanguage: "en",
    rating: 7.6,
    voteCount: 18400,
    seeds: ["Dune", "Interstellar"],
    overview: "A linguist is recruited.",
  }, 12);
  assert.equal(
    line,
    "12 | Arrival (2016) | movie | Science Fiction, Drama | en | 7.6/10 from 18k votes | via: Dune, Interstellar | A linguist is recruited.",
  );
});

test("assembleRows keeps ranking order, drops unknown or repeated numbers, and merges thin themes", () => {
  const pool = [];
  for (let id = 1; id <= 16; id += 1) {
    pool.push({ id, type: "movie", title: `Title ${id}`, seeds: ["X"] });
  }
  const picks = [{ number: 999, category: "Perfect Match", row: "Wild Cards", reason: "Invented" }];
  for (let id = 1; id <= 16; id += 1) {
    let row = "Hidden Gems";
    if (id === 15 || id === 16) row = "Wild Cards";
    picks.push({ number: id, category: "Highly Likely", row, reason: `Reason ${id}` });
  }
  picks.push({ number: 1, category: "Perfect Match", row: "Wild Cards", reason: "Repeat" });

  const rows = recommend.assembleRows(picks, pool);

  assert.deepEqual(
    rows.map((row) => [row.title, row.items.map((item) => item.id)]),
    [
      ["Best Matches", [1, 2, 3, 4, 5, 6, 7, 8]],
      ["Hidden Gems", [9, 10, 11, 12, 13, 14]],
      ["More Picks", [15, 16]],
    ],
  );
  assert.equal(rows[0].items[0].reason, "Reason 1");
  assert.equal(rows[0].items[0].seeds, undefined);
});

test("buildMatchInput includes rich title details and a fixed verdict", () => {
  const input = ai.buildMatchInput(
    tasteWith(),
    {
      title: "Arrival",
      release_date: "2016-11-10",
      genres: [{ name: "Drama" }],
      runtime: 116,
      credits: {
        crew: [{ job: "Director", name: "Denis Villeneuve" }],
        cast: [{ name: "Amy Adams" }],
      },
      keywords: { keywords: [{ name: "linguistics" }] },
      overview: "A linguist is recruited.",
    },
    "movie",
    { category: "Highly Likely", reason: "Same cerebral calm as your favorites." },
  );

  assert.match(input, /Directed by: Denis Villeneuve/);
  assert.match(input, /Runtime: 116 min/);
  assert.match(input, /Keywords: linguistics/);
  assert.match(input, /use it exactly\): Highly Likely/);
});

test("reasoning models get a reasoning effort and a larger output limit", () => {
  assert.deepEqual(ai.modelSettings("gpt-4o-mini", 700), {
    model: "gpt-4o-mini",
    max_output_tokens: 700,
  });
  const settings = ai.modelSettings("gpt-5-mini", 700);
  assert.equal(settings.reasoning.effort, "low");
  assert.ok(settings.max_output_tokens >= 12000);
});

test("rankCandidates reports an error instead of returning an empty page", async () => {
  const pool = [{ id: 1, type: "movie", title: "Title 1", rating: 7, voteCount: 50 }];
  const answer = (picks) => async () => ({ picks });

  await assert.rejects(
    recommend.rankCandidates(answer([]), "test-model", tasteWith(), pool),
    /no usable picks \(0 returned for 1 candidates\)/,
  );
  const rows = await recommend.rankCandidates(
    answer([{ number: 1, category: "Highly Likely", row: "Hidden Gems", reason: "Fits" }]),
    "test-model",
    tasteWith(),
    pool,
  );
  assert.equal(rows[0].items[0].title, "Title 1");
});
