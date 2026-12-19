// Recommendation engine: gathers candidates from TMDB, describes them and the
// viewer to OpenAI, and turns the ranked answer into rows for the app.
//
// The pure helpers (describeTaste, buildCandidatePool, assembleRows, ...) take
// plain data so tests and the bench script can use them without network calls.

const validation = require("./validation");
const itemKey = validation.itemKey;
const normalizedTitle = validation.normalizedTitle;
const tmdbMovie = validation.tmdbMovie;

// Verdicts the ranking step may give. Weaker fits are left out of the list
// instead of being recommended with a low label.
const RANKED_CATEGORIES = ["Perfect Match", "Highly Likely", "Worth a Watch"];

// The first row is always the top of the ranking; the rest are themes.
const BEST_ROW = "Best Matches";
const BEST_ROW_SIZE = 8;
const THEME_ROWS = [
  "More Like Your Favorites",
  "Hidden Gems",
  "Big Screen Energy",
  "Easy Watching",
  "Smart & Thought-Provoking",
  "High-Intensity Picks",
  "Feel-Good Picks",
  "Worth Exploring",
  "Wild Cards",
];
const LEFTOVER_ROW = "More Picks";
const MIN_THEME_ROW_SIZE = 3;
const MAX_ROW_SIZE = 10;

const MAX_SEEDS = 8;
const MAX_POOL_SIZE = 80;
const MIN_VOTES = 30;

// Preference answers that mean "no preference" and add nothing to a prompt.
const NEUTRAL_ANSWERS = ["", "surprise me", "no preference", "movies and tv"];

// -----------------------------
// Describing the viewer
// -----------------------------

// "Arrival (2016, movie; Science Fiction, Drama)"
function describeTitle(item) {
  const facts = [];
  if (item.year) facts.push(item.year);
  facts.push(item.type === "tv" ? "TV series" : "movie");
  let text = `${item.title || "Untitled"} (${facts.join(", ")}`;
  if (Array.isArray(item.genres) && item.genres.length) {
    text += `; ${item.genres.join(", ")}`;
  }
  return `${text})`;
}

function isNeutral(answer) {
  return NEUTRAL_ANSWERS.includes(String(answer || "").trim().toLowerCase());
}

// Writes the viewer's taste as short labelled lists, newest signals first.
function describeTaste(taste) {
  const lines = [];
  const favorites = taste.favorites.slice().reverse();
  lines.push("Favorites (newest first):");
  for (const favorite of favorites) {
    lines.push(`- ${describeTitle(favorite)}`);
  }

  const reactionLabels = [
    ["love", "Loved it"],
    ["watch", "Want to watch"],
    ["no", "Not for me"],
  ];
  for (const [value, label] of reactionLabels) {
    const titles = taste.feedback
      .filter((item) => item.value === value)
      .reverse()
      .slice(0, 20);
    if (titles.length) {
      lines.push(`${label}:`);
      for (const title of titles) {
        lines.push(`- ${describeTitle(title)}`);
      }
    }
  }

  const preferences = taste.preferences || {};
  const preferenceLines = [];
  if (!isNeutral(preferences.mood)) {
    preferenceLines.push(`- Mood tonight: ${preferences.mood}`);
  }
  if (!isNeutral(preferences.pace)) {
    preferenceLines.push(`- Pacing: ${preferences.pace}`);
  }
  if (!isNeutral(preferences.format)) {
    preferenceLines.push(`- Format: ${preferences.format} only`);
  }
  if (preferenceLines.length) {
    lines.push("Preferences:");
    lines.push(...preferenceLines);
  } else {
    lines.push("Preferences: none given");
  }

  return lines.join("\n");
}

// -----------------------------
// Gathering candidates
// -----------------------------

// Picks which titles to ask TMDB for recommendations from: the newest
// favorites first, then titles the viewer marked "Loved it".
function chooseSeeds(taste) {
  const seeds = [];
  const used = new Set();
  const newestFavorites = taste.favorites.slice().reverse();
  const lovedTitles = taste.feedback
    .filter((item) => item.value === "love")
    .reverse();

  for (const title of newestFavorites.slice(0, 6).concat(lovedTitles, newestFavorites)) {
    const id = itemKey(title);
    if (seeds.length >= MAX_SEEDS) break;
    if (used.has(id)) continue;
    used.add(id);
    seeds.push(title);
  }
  return seeds;
}

// Which format the viewer asked for: "movie", "tv", or "" for both.
function preferredType(taste) {
  const format = String((taste.preferences && taste.preferences.format) || "")
    .trim()
    .toLowerCase();
  if (format === "movies") return "movie";
  if (format === "tv shows") return "tv";
  return "";
}

// How well regarded a title is, from 0 to 1. Ratings with few votes count less.
function qualityScore(candidate) {
  const confidence = Math.min(1, Math.log10(candidate.voteCount + 1) / 3);
  return (candidate.rating / 10) * confidence;
}

// Orders the pool: titles suggested by several favorites first, then quality.
// This decides only who reaches the AI; the AI does the real ranking.
function poolScore(entry) {
  return entry.seeds.length * 0.35 + qualityScore(entry.candidate);
}

// Combines TMDB recommendation results into one deduplicated, filtered pool.
// seedResults: [{ seed, type, results: [raw TMDB items] }]
// recentlyShown: title IDs recommended recently, skipped while enough remain.
function buildCandidatePool(seedResults, taste, recentlyShown, today) {
  if (!today) {
    today = new Date().toISOString().slice(0, 10);
  }
  const shown = new Set(Array.isArray(recentlyShown) ? recentlyShown : []);

  // Never recommend favorites or titles already seen, loved, or rejected.
  const excluded = new Set(taste.favorites.map(itemKey));
  for (const item of taste.feedback) {
    if (item.value === "seen" || item.value === "no" || item.value === "love") {
      excluded.add(itemKey(item));
    }
  }

  const entries = new Map();
  const namesUsed = new Map();
  for (const { seed, type, results } of seedResults) {
    if (!Array.isArray(results)) continue;
    for (const raw of results) {
      const candidate = tmdbMovie(raw, type);
      const id = itemKey(candidate);
      const name = normalizedTitle(candidate);
      const isUsable =
        candidate.poster &&
        name &&
        !excluded.has(id) &&
        candidate.voteCount >= MIN_VOTES &&
        candidate.releaseDate &&
        candidate.releaseDate <= today;
      if (!isUsable) continue;

      // The same title can come from several favorites; remember each one.
      const existingId = namesUsed.get(name);
      if (existingId && existingId !== id) continue;
      namesUsed.set(name, id);

      let entry = entries.get(id);
      if (!entry) {
        entry = { candidate, seeds: [] };
        entries.set(id, entry);
      }
      if (seed && seed.title && !entry.seeds.includes(seed.title)) {
        entry.seeds.push(seed.title);
      }
    }
  }

  let pool = Array.from(entries.values());

  // Respect a Movies-only or TV-only answer, unless it would leave too little.
  const type = preferredType(taste);
  if (type) {
    const matching = pool.filter((entry) => entry.candidate.type === type);
    if (matching.length >= 20) {
      pool = matching;
    }
  }

  // Avoid repeating recent recommendations, unless that would leave too few.
  const fresh = pool.filter((entry) => !shown.has(itemKey(entry.candidate)));
  if (fresh.length >= 15) {
    pool = fresh;
  }

  pool.sort((first, second) => poolScore(second) - poolScore(first));
  return pool.slice(0, MAX_POOL_SIZE).map((entry) => ({
    ...entry.candidate,
    seeds: entry.seeds,
  }));
}

// Loads TMDB recommendations for each seed and builds the candidate pool.
async function getCandidates(tmdb, taste, page, recentlyShown) {
  let requestedPage = Number(page);
  if (!requestedPage) {
    requestedPage = 1;
  }
  const firstPage = Math.max(1, Math.min(3, requestedPage));

  const requests = [];
  for (const seed of chooseSeeds(taste)) {
    for (let offset = 0; offset < 2; offset += 1) {
      requests.push(
        tmdb(`${seed.type}/${seed.id}/recommendations`, {
          page: firstPage + offset,
          language: "en-US",
        })
          .then((response) => ({ seed, type: seed.type, results: response.results }))
          // One unavailable seed should not stop the others.
          .catch(() => ({ seed, type: seed.type, results: [] })),
      );
    }
  }
  const seedResults = await Promise.all(requests);
  return buildCandidatePool(seedResults, taste, recentlyShown);
}

// -----------------------------
// Asking OpenAI to rank
// -----------------------------

// One compact line per candidate keeps the prompt short and easy to scan.
// The number is how the AI refers back to a title in its answer.
// "12 | Arrival (2016) | movie | Science Fiction, Drama | en | 7.6/10 from 18k votes | via: Dune, Interstellar | A linguist..."
function describeCandidate(candidate, number) {
  const votes =
    candidate.voteCount >= 1000
      ? `${Math.round(candidate.voteCount / 1000)}k`
      : String(candidate.voteCount);
  const parts = [
    String(number),
    `${candidate.title} (${candidate.year || "n/a"})`,
    candidate.type === "tv" ? "TV series" : "movie",
    (candidate.genres || []).join(", ") || "genre n/a",
    candidate.originalLanguage || "language n/a",
    `${Number(candidate.rating).toFixed(1)}/10 from ${votes} votes`,
  ];
  if (candidate.seeds && candidate.seeds.length) {
    parts.push(`via: ${candidate.seeds.join(", ")}`);
  }
  parts.push(String(candidate.overview || "").slice(0, 240));
  return parts.join(" | ");
}

const RANKING_INSTRUCTIONS = `You are the recommendation engine for ReelMatch: a film and TV curator with deep, specific knowledge of directors, tone, craft, and reputation. Your job is to rank candidate titles for one viewer, best fit first.

How to read the viewer
- Favorites are the strongest signal. Look past genre labels to what they share: tone, themes, pacing, storytelling style, filmmakers, era, scale, and emotional register.
- "Loved it" is a strong positive. "Want to watch" shows interest. "Not for me" is a strong negative: rank down candidates that share what likely put the viewer off.
- Mood tonight, when given, matters most for the top five picks. Pacing is a softer signal. A format preference has already filtered the list.
- "via" names the favorites whose TMDB recommendations surfaced a candidate. Several sources is a good sign but not proof; judge the fit yourself.

How to rank
- Use the details given plus your own knowledge of each title. Rank only titles from the candidate list, each at most once.
- Fit beats fame. A lesser-known title that fits closely outranks a famous one that fits loosely. Do not favor popularity for its own sake.
- Prefer titles that are well made and well regarded, but a cult favorite that fits this viewer is a great pick.
- Pick 1 is shown as "Tonight's top pick": it must be an excellent fit and match the mood if one is given.
- Keep the top eight varied: no more than two from the same franchise, and not all from the same source favorite.
- Return 30 to 45 picks. Leave out anything you would call an unlikely match.

Verdicts (be strict and consistent)
- Perfect Match: fits what the viewer loves on several dimensions at once; you would stake your reputation on it. Use for at most five picks.
- Highly Likely: a strong fit on the main dimensions.
- Worth a Watch: a good title with a partial fit, or a deliberate stretch that broadens their taste.

For each pick
- number: the candidate's number, the first value on its line.
- row: the one theme that describes it best.
- reason: at most 14 words, for the viewer. Be concrete and name a favorite or a specific quality, for example "The same slow-dread atmosphere as Hereditary, set in a sunlit commune." No hype words, no spoilers, no exclamation marks.`;

// The viewer and candidates change on every request, so they go in the input.
function buildRankingInput(taste, pool) {
  return `Viewer\n${describeTaste(taste)}\n\nCandidates (${pool.length})\n${pool
    .map((candidate, index) => describeCandidate(candidate, index + 1))
    .join("\n")}`;
}

const RANKING_SCHEMA = {
  type: "object",
  properties: {
    picks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          number: { type: "integer" },
          category: { type: "string", enum: RANKED_CATEGORIES },
          row: { type: "string", enum: THEME_ROWS },
          reason: { type: "string" },
        },
        required: ["number", "category", "row", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["picks"],
  additionalProperties: false,
};

// Turns the ranked picks into app rows: the top picks first, then themes.
// Unknown or repeated numbers are skipped, so the AI can never add a title.
function assembleRows(picks, pool) {
  const used = new Set();
  const ranked = [];
  for (const pick of Array.isArray(picks) ? picks : []) {
    const candidate = pool[pick.number - 1];
    if (!candidate || used.has(pick.number)) continue;
    used.add(pick.number);

    let category = pick.category;
    if (!RANKED_CATEGORIES.includes(category)) category = "Worth a Watch";
    let row = pick.row;
    if (!THEME_ROWS.includes(row)) row = LEFTOVER_ROW;

    const item = { ...candidate, category, reason: String(pick.reason || "").slice(0, 160) };
    delete item.seeds;
    ranked.push({ item, row });
  }

  if (!ranked.length) return [];

  const rows = [
    { title: BEST_ROW, items: ranked.slice(0, BEST_ROW_SIZE).map((entry) => entry.item) },
  ];

  // Group the rest by theme, keeping each theme's best-ranked title first.
  const themes = new Map();
  for (const { item, row } of ranked.slice(BEST_ROW_SIZE)) {
    if (!themes.has(row)) themes.set(row, []);
    themes.get(row).push(item);
  }
  const leftovers = [];
  for (const [title, items] of themes) {
    if (title === LEFTOVER_ROW || items.length < MIN_THEME_ROW_SIZE) {
      leftovers.push(...items);
    } else {
      rows.push({ title, items: items.slice(0, MAX_ROW_SIZE) });
      leftovers.push(...items.slice(MAX_ROW_SIZE));
    }
  }
  if (leftovers.length) {
    rows.push({ title: LEFTOVER_ROW, items: leftovers.slice(0, MAX_ROW_SIZE) });
  }
  return rows;
}

// Ranks the pool with OpenAI and returns the rows for the app.
async function rankCandidates(askOpenAI, model, taste, pool) {
  const result = await askOpenAI({
    model,
    instructions: RANKING_INSTRUCTIONS,
    input: buildRankingInput(taste, pool),
    schema: RANKING_SCHEMA,
    schemaName: "reelmatch_ranking",
    maxOutputTokens: 4000,
  });
  const rows = assembleRows(result.picks, pool);
  if (!rows.length) {
    // An empty page would hide the problem, so report it and log the details.
    const count = Array.isArray(result.picks) ? result.picks.length : 0;
    throw new Error(
      `AI ranking had no usable picks (${count} returned for ${pool.length} candidates)`,
    );
  }
  return rows;
}

module.exports = {
  RANKED_CATEGORIES,
  RANKING_INSTRUCTIONS,
  THEME_ROWS,
  assembleRows,
  buildCandidatePool,
  buildRankingInput,
  chooseSeeds,
  describeCandidate,
  describeTaste,
  describeTitle,
  getCandidates,
  rankCandidates,
};
