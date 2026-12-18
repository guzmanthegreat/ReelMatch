// ReelMatch backend
//
// This file does four jobs:
// 1. Serves the React build.
// 2. Talks to TMDB without exposing the TMDB token to the browser.
// 3. Uses OpenAI to rank verified movie candidates.
// 4. Streams match explanations back to the React app.

const express = require("express");
const path = require("node:path");
require("dotenv").config({ quiet: true });

const config = require("./config");
const {
  MATCH_CATEGORIES,
  cleanText,
  isValidTitle,
  sendError,
  tmdbMovie,
  validateTaste,
} = require("./validation");
const { tmdb } = require("./tmdb");
const {
  MATCH_INSTRUCTIONS,
  askOpenAI,
  buildMatchInput,
  modelSettings,
  sendSse,
} = require("./ai");
const recommend = require("./recommend");
const catalog = require("./catalog");
const { requireAI } = require("./rateLimit");

const app = express();

// Render sits in front of this server as a proxy. This setting lets Express
// read the real visitor IP for the simple in-memory request limiter.
app.disable("x-powered-by");
app.set("trust proxy", 1);

// Reject very large request bodies before they reach the route handlers.
app.use(express.json({ limit: "32kb" }));

// -----------------------------
// TMDB routes
// -----------------------------

// Lets Render check whether the server is running and whether APIs are configured.
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    service: "ReelMatch",
    tmdbConfigured: Boolean(config.TMDB_TOKEN),
    aiEnabled: config.AI_ENABLED,
  });
});

// Searches TMDB and returns movie and TV results in the app's shared format.
app.get("/api/search", async (req, res) => {
  const query = cleanText(req.query.query || req.query.q, 100).trim();
  if (query.length < 2) {
    return res.status(400).json({ error: "Enter at least two characters." });
  }
  try {
    res.json(await catalog.searchTitles(tmdb, query));
  } catch (error) {
    sendError(res, error, "Search");
  }
});

// Loads the predefined TMDB collections for the onboarding screen.
app.get("/api/discovery", async (req, res) => {
  try {
    res.json({ rows: await catalog.loadDiscoveryRows(tmdb) });
  } catch (error) {
    sendError(res, error, "Discovery collections");
  }
});

// -----------------------------
// Recommendations
// -----------------------------

// requireAI checks the AI setting and request limits before this route runs.
app.post("/api/recommend", requireAI, async (req, res) => {
  const taste = validateTaste(req.body);
  if (!taste) {
    return res.status(400).json({ error: "Choose at least one valid favorite." });
  }

  try {
    // Recently recommended title IDs, so a new batch can avoid repeats.
    const history = (Array.isArray(req.body.exclude) ? req.body.exclude : [])
      .filter((id) => typeof id === "string")
      .slice(-250);

    const pool = await recommend.getCandidates(tmdb, taste, req.body.page, history);
    if (pool.length === 0) {
      return res.json({ rows: [] });
    }

    // OpenAI ranks the verified candidates; rows are built from its ranking.
    const rows = await recommend.rankCandidates(
      askOpenAI,
      config.OPENAI_RANK_MODEL,
      taste,
      pool,
    );
    return res.json({ rows });
  } catch (error) {
    return sendError(res, error, "Recommendations");
  }
});

// -----------------------------
// Streaming match explanation
// -----------------------------

// Matches the model's first line to a category, or falls back to a safe one.
function readCategory(line) {
  const text = line.trim().toLowerCase();
  return (
    MATCH_CATEGORIES.find((category) => category.toLowerCase() === text) ||
    "Worth a Watch"
  );
}

// Sends a title's category and explanation to the browser as the AI responds.
app.post("/api/match/stream", requireAI, async (req, res) => {
  const taste = validateTaste(req.body);
  const requestedTitle = req.body && req.body.title;
  if (!taste || !isValidTitle(requestedTitle)) {
    return res
      .status(400)
      .json({ error: "Select a title and at least one favorite." });
  }

  // A title opened from recommendations keeps the verdict it was ranked with,
  // so Discover and the match page never disagree.
  const requestedVerdict = req.body.verdict;
  const verdict =
    requestedVerdict && MATCH_CATEGORIES.includes(requestedVerdict.category)
      ? {
          category: requestedVerdict.category,
          reason: cleanText(requestedVerdict.reason, 160),
        }
      : null;

  // Tell browsers and proxies not to buffer the response. Otherwise the user
  // would see the entire explanation at once instead of word by word.
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();

  try {
    // Credits and keywords make the explanation specific (director, cast, themes).
    const raw = await tmdb(`${requestedTitle.type}/${requestedTitle.id}`, {
      append_to_response: "credits,keywords",
      language: "en-US",
    });
    const title = tmdbMovie(raw, requestedTitle.type);
    const stream = await config.openai.responses.create({
      ...modelSettings(config.OPENAI_MODEL, 700),
      instructions: MATCH_INSTRUCTIONS,
      input: buildMatchInput(taste, raw, requestedTitle.type, verdict),
      stream: true,
    });

    // Send whole words, so the typing animation never shows half a word.
    let pendingWords = "";
    function sendWords(text) {
      const pieces = (pendingWords + text).split(/(?<=\s)/);
      pendingWords = pieces.pop();
      for (const word of pieces) sendSse(res, "delta", { text: word });
    }

    // The first line is the category; everything after it is the explanation.
    let header = "";
    let categorySent = false;
    function sendCategory(line) {
      const category = verdict ? verdict.category : readCategory(line);
      sendSse(res, "category", { category });
      categorySent = true;
    }

    for await (const event of stream) {
      if (event.type !== "response.output_text.delta") continue;
      const text = event.delta || "";
      if (categorySent) {
        sendWords(text);
        continue;
      }
      header += text;
      const lineBreak = header.match(/\r?\n/);
      if (lineBreak) {
        sendCategory(header.slice(0, lineBreak.index));
        sendWords(header.slice(lineBreak.index + lineBreak[0].length));
      }
    }

    // If the model never wrote a category line, treat everything as explanation.
    if (!categorySent) {
      sendCategory("");
      sendWords(header.trim());
    }
    if (pendingWords) {
      sendSse(res, "delta", { text: pendingWords });
    }
    sendSse(res, "done", { title });
  } catch (error) {
    console.error("[ReelMatch] Match analysis stream:", error.message);
    sendSse(res, "error", {
      error:
        error.status === 503
          ? error.message
          : "Match analysis temporarily unavailable.",
    });
  }
  res.end();
});

// -----------------------------
// Static frontend and startup
// -----------------------------

const distPath = path.resolve(__dirname, "../dist");
// Serve the production React files from the same Express server as the API.
app.use(express.static(distPath));

// Return JSON for unknown API routes, but let React handle browser routes.
app.use("/api", (req, res) => {
  res.status(404).json({ error: "API route not found." });
});
app.get("/{*path}", (req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

if (require.main === module) {
  // Start the server only when this file is run directly, not when tests import it.
  app.listen(config.PORT, "0.0.0.0", () => {
    console.log(`ReelMatch API running on port ${config.PORT}`);
  });
}

// Export the app and validation helpers so tests can use them without starting the server.
module.exports = app;
module.exports.validateTaste = validateTaste;
module.exports.cleanText = cleanText;
module.exports.categories = MATCH_CATEGORIES;
