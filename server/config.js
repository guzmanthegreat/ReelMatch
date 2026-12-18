const OpenAI = require("openai");

// Server settings and API credentials, from Render or the local .env file.
const PORT = Number(process.env.PORT) || 3001;
const TMDB_TOKEN = process.env.TMDB_TOKEN || process.env.TMDB_READ_ACCESS_TOKEN;
const AI_ENABLED = process.env.ENABLE_PUBLIC_AI === "true";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

// Ranking a whole candidate list benefits most from a stronger model, so it
// can use its own model. Without one it uses OPENAI_MODEL.
const OPENAI_RANK_MODEL = process.env.OPENAI_RANK_MODEL || OPENAI_MODEL;

// These limits are a basic safety net for the demo. They reset when the
// server restarts, so a larger production app should use Redis later.
const AI_WINDOW_MS = 60 * 60 * 1000;
const AI_PER_IP_LIMIT = Number(process.env.AI_PER_IP_LIMIT) || 20;
const AI_GLOBAL_LIMIT = Number(process.env.AI_GLOBAL_LIMIT) || 500;

// OpenAI is optional while developing the non-AI parts of the app. The app
// gives a clear 503 error instead of crashing if the key is missing.
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      timeout: 25000,
      maxRetries: 0,
    })
  : null;

module.exports = {
  PORT,
  TMDB_TOKEN,
  AI_ENABLED,
  OPENAI_MODEL,
  OPENAI_RANK_MODEL,
  AI_WINDOW_MS,
  AI_PER_IP_LIMIT,
  AI_GLOBAL_LIMIT,
  openai,
};
