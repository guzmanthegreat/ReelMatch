// Recommendation bench: runs sample taste profiles through the old and new
// ranking and prints both top tens, so prompt changes can be judged on real
// output instead of guesses.
//
// Needs TMDB_READ_ACCESS_TOKEN and OPENAI_API_KEY in .env. Each profile costs
// two OpenAI ranking calls (one with --no-legacy).
//
//   npm run bench
//   npm run bench -- --profile horror
//   npm run bench -- --model gpt-5-mini --no-legacy
//   npm run bench > bench-results.md

const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const config = require("../server/config");
const { tmdb } = require("../server/tmdb");
const { askOpenAI } = require("../server/ai");
const recommend = require("../server/recommend");
const { tmdbMovie, itemKey, MATCH_CATEGORIES } = require("../server/validation");

// -----------------------------
// Sample viewers
// -----------------------------

const PROFILES = [
  {
    name: "horror",
    label: "Elevated horror fan",
    favorites: [
      ["movie", "Hereditary", 2018],
      ["movie", "The Witch", 2015],
      ["movie", "Midsommar", 2019],
      ["movie", "It Follows", 2014],
    ],
    notForMe: [["movie", "Annabelle", 2014]],
    preferences: { mood: "Something intense", pace: "Slow burn", format: "Movies" },
  },
  {
    name: "family",
    label: "Family movie night",
    favorites: [
      ["movie", "Coco", 2017],
      ["movie", "Paddington 2", 2017],
      ["movie", "Spirited Away", 2001],
      ["movie", "Up", 2009],
    ],
    notForMe: [],
    preferences: { mood: "Feel-good", pace: "No preference", format: "Movies" },
  },
  {
    name: "prestige-tv",
    label: "Prestige TV viewer",
    favorites: [
      ["tv", "Succession", 2018],
      ["tv", "The Wire", 2002],
      ["tv", "Mad Men", 2007],
      ["tv", "Better Call Saul", 2015],
    ],
    notForMe: [["tv", "Riverdale", 2017]],
    preferences: { mood: "Surprise me", pace: "Slow burn", format: "TV shows" },
  },
  {
    name: "cerebral-scifi",
    label: "Cerebral sci-fi, mixed formats",
    favorites: [
      ["movie", "Arrival", 2016],
      ["movie", "Ex Machina", 2015],
      ["tv", "Severance", 2022],
      ["movie", "Blade Runner 2049", 2017],
    ],
    notForMe: [["movie", "Transformers: Age of Extinction", 2014]],
    preferences: { mood: "Mind-bending", pace: "No preference", format: "Movies and TV" },
  },
  {
    name: "comedy",
    label: "Comfort comedy, light mood",
    favorites: [
      ["movie", "Superbad", 2007],
      ["tv", "Parks and Recreation", 2009],
      ["movie", "The Grand Budapest Hotel", 2014],
      ["movie", "Hunt for the Wilderpeople", 2016],
    ],
    notForMe: [],
    preferences: { mood: "Easy watching", pace: "Fast-paced", format: "Movies and TV" },
  },
];

// -----------------------------
// The old ranking, kept here only for comparison
// -----------------------------

const LEGACY_ROWS = [
  "Best Matches",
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

async function legacyRank(model, taste, pool) {
  // The old pool was ordered by rating and vote count alone.
  const ordered = pool
    .slice()
    .sort(
      (first, second) =>
        second.rating * Math.log1p(second.voteCount) -
        first.rating * Math.log1p(first.voteCount),
    );
  const candidates = ordered.map((item) => ({
    id: itemKey(item),
    title: item.title,
    overview: item.overview,
    year: item.year,
    rating: item.rating,
  }));
  const prompt = `You are ReelMatch, a playful but accurate spoiler-free film advisor. Rank verified candidate IDs only. Use favorites as strong positive signals; Loved It as positive; Not for Me as negative; Want to Watch as interest only; Already Seen as neutral. Preferences are optional. Do not invent facts. Organize candidates across exactly these rows: ${JSON.stringify(LEGACY_ROWS)}. Each row should contain 5 to 8 different candidate IDs when possible. Every candidate ID may appear only once across the entire response. Return only the category for each pick; do not write explanations here because explanations are generated on the match-details screen.\nTaste: ${JSON.stringify(taste)}\nCandidates: ${JSON.stringify(candidates)} `;

  const result = await askOpenAI({
    model,
    input: prompt,
    schemaName: "reelmatch_recommendations",
    maxOutputTokens: 3000,
    schema: {
      type: "object",
      properties: {
        rows: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              picks: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    category: { type: "string", enum: MATCH_CATEGORIES },
                  },
                  required: ["id", "category"],
                  additionalProperties: false,
                },
              },
            },
            required: ["title", "picks"],
            additionalProperties: false,
          },
        },
      },
      required: ["rows"],
      additionalProperties: false,
    },
  });

  const byId = new Map(pool.map((item) => [itemKey(item), item]));
  const ranked = [];
  const used = new Set();
  for (const row of result.rows || []) {
    for (const pick of row.picks || []) {
      const item = byId.get(pick.id);
      if (!item || used.has(pick.id)) continue;
      used.add(pick.id);
      ranked.push({ ...item, category: pick.category, reason: "" });
    }
  }
  return ranked;
}

// -----------------------------
// Running the bench
// -----------------------------

// Finds a title on TMDB by name and year.
async function findTitle([type, query, year]) {
  const yearParameter = type === "tv" ? "first_air_date_year" : "primary_release_year";
  const response = await tmdb(`search/${type}`, {
    query,
    [yearParameter]: year,
    language: "en-US",
  });
  const raw = (response.results || [])[0];
  if (!raw) {
    throw new Error(`Could not find ${type} "${query}" (${year}) on TMDB`);
  }
  return tmdbMovie(raw, type);
}

async function buildTaste(profile) {
  const favorites = await Promise.all(profile.favorites.map(findTitle));
  const notForMe = await Promise.all(profile.notForMe.map(findTitle));
  const slim = (item) => ({
    id: item.id,
    type: item.type,
    title: item.title,
    year: item.year,
    genres: item.genres,
  });
  return {
    favorites: favorites.map(slim),
    feedback: notForMe.map((item) => ({ ...slim(item), value: "no" })),
    preferences: profile.preferences,
  };
}

function printTopTen(heading, items, seconds) {
  console.log(`\n**${heading}** (${seconds.toFixed(1)}s, ${items.length} picks)\n`);
  items.slice(0, 10).forEach((item, index) => {
    const kind = item.type === "tv" ? "TV" : "film";
    let line = `${index + 1}. ${item.title} (${item.year}, ${kind}) — ${item.category}`;
    if (item.reason) line += ` — ${item.reason}`;
    console.log(line);
  });
}

function readArguments() {
  const args = process.argv.slice(2);
  const valueAfter = (flag) => {
    const index = args.indexOf(flag);
    return index === -1 ? null : args[index + 1];
  };
  return {
    profile: valueAfter("--profile"),
    model: valueAfter("--model") || config.OPENAI_RANK_MODEL,
    legacyModel: valueAfter("--legacy-model") || config.OPENAI_MODEL,
    legacy: !args.includes("--no-legacy"),
  };
}

async function main() {
  if (!config.TMDB_TOKEN || !config.openai) {
    console.error(
      "Add TMDB_READ_ACCESS_TOKEN and OPENAI_API_KEY to .env first (see .env.example).",
    );
    process.exit(1);
  }

  const options = readArguments();
  const profiles = options.profile
    ? PROFILES.filter((profile) => profile.name === options.profile)
    : PROFILES;
  if (!profiles.length) {
    console.error(`Unknown profile. Choose from: ${PROFILES.map((p) => p.name).join(", ")}`);
    process.exit(1);
  }

  console.log(`# ReelMatch recommendation bench`);
  console.log(`\nNew ranking model: ${options.model}`);
  if (options.legacy) console.log(`Old ranking model: ${options.legacyModel}`);

  for (const profile of profiles) {
    console.log(`\n## ${profile.label}`);
    try {
      const taste = await buildTaste(profile);
      console.log(`\nFavorites: ${taste.favorites.map((item) => item.title).join(", ")}`);
      const preferences = Object.values(profile.preferences).join(" · ");
      console.log(`Preferences: ${preferences}`);

      const pool = await recommend.getCandidates(tmdb, taste, 1, []);
      console.log(`Candidates sent to the AI: ${pool.length}`);

      if (options.legacy) {
        const started = Date.now();
        const before = await legacyRank(options.legacyModel, taste, pool);
        printTopTen("Before: old prompt", before, (Date.now() - started) / 1000);
      }

      const started = Date.now();
      const rows = await recommend.rankCandidates(askOpenAI, options.model, taste, pool);
      const after = rows.flatMap((row) => row.items);
      printTopTen("After: new prompt", after, (Date.now() - started) / 1000);
      console.log(`\nRows: ${rows.map((row) => `${row.title} (${row.items.length})`).join(", ")}`);
    } catch (error) {
      console.log(`\nFailed: ${error.message}`);
    }
  }
}

main();
