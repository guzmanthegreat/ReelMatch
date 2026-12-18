const config = require("./config");

// This simple limiter is intentionally kept in one file. It resets when the
// server restarts; use a shared store later if the app needs to scale.
const requestsByIp = new Map();
let allAiRequests = [];

// Allows a request only when both the per-IP and total limits have room.
function allowAiRequest(ip) {
  // Count only requests from the last hour.
  const now = Date.now();
  const isRecent = (timestamp) => timestamp > now - config.AI_WINDOW_MS;
  const ipRequests = (requestsByIp.get(ip) || []).filter(isRecent);
  allAiRequests = allAiRequests.filter(isRecent);

  if (
    ipRequests.length >= config.AI_PER_IP_LIMIT ||
    allAiRequests.length >= config.AI_GLOBAL_LIMIT
  ) {
    return false;
  }

  ipRequests.push(now);
  allAiRequests.push(now);
  requestsByIp.set(ip, ipRequests);
  return true;
}

// Blocks AI routes when AI is off, unconfigured, or over its request limit.
// This runs before the expensive OpenAI routes.
function requireAI(req, res, next) {
  if (!config.AI_ENABLED) {
    return res.status(503).json({
      error: "AI features are temporarily disabled for public visitors.",
    });
  }
  if (!config.openai) {
    return res.status(503).json({ error: "AI is not configured." });
  }
  if (!allowAiRequest(req.ip)) {
    return res.status(429).json({
      error: "AI request limit reached. Please try again later.",
    });
  }
  next();
}

module.exports = { requireAI };
