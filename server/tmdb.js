const config = require("./config");

// Sends a request to TMDB and returns the JSON response.
// The browser never sees the TMDB token; it only calls our own /api routes.
async function tmdb(route, params = {}) {
  if (!config.TMDB_TOKEN) {
    const error = new Error("TMDB is not configured");
    error.status = 503;
    throw error;
  }

  const url = new URL(`https://api.themoviedb.org/3/${route}`);
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, String(value));
  }

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${config.TMDB_TOKEN}`,
      accept: "application/json",
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    const error = new Error("TMDB request failed");
    error.status = 502;
    throw error;
  }
  return response.json();
}

module.exports = { tmdb };
