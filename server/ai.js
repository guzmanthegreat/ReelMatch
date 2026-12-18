const config = require("./config");
const { MATCH_CATEGORIES } = require("./validation");
const { describeTaste } = require("./recommend");

// Reasoning models (o-series, GPT-5 family) think before answering. Their
// thinking counts toward the output limit, so they need a larger limit, and a
// low effort keeps them fast enough for a web request.
function isReasoningModel(model) {
  return /^(o\d|gpt-5)/i.test(String(model || ""));
}

// Request settings that depend on the model.
function modelSettings(model, maxOutputTokens) {
  if (isReasoningModel(model)) {
    return {
      model,
      reasoning: { effort: "low" },
      max_output_tokens: Math.max(maxOutputTokens * 3, 12000),
    };
  }
  return { model, max_output_tokens: maxOutputTokens };
}

// Requests structured JSON from OpenAI and converts it into JavaScript data.
// instructions hold the fixed rules; input holds this request's data. Keeping
// the fixed part first and identical lets OpenAI cache it between requests.
async function askOpenAI({
  model = config.OPENAI_MODEL,
  instructions,
  input,
  schema,
  schemaName,
  maxOutputTokens = 4000,
}) {
  // Structured JSON output is easier to validate than free-form text.
  const response = await config.openai.responses.create({
    ...modelSettings(model, maxOutputTokens),
    instructions,
    input,
    text: {
      format: {
        type: "json_schema",
        name: schemaName,
        strict: true,
        schema,
      },
    },
  });

  if (response.status === "incomplete") {
    throw new Error("AI response was cut off before it finished");
  }
  if (!response.output_text) {
    throw new Error("AI returned no text");
  }
  return JSON.parse(response.output_text);
}

// Sends one named Server-Sent Event to the browser.
function sendSse(res, eventName, data) {
  // Server-Sent Events use a simple text format: event name, JSON data, blank
  // line. The frontend reads these events as the AI response arrives.
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

// -----------------------------
// Match explanation
// -----------------------------

const MATCH_INSTRUCTIONS = `You are ReelMatch: a friend with wide, deep taste in film and TV, telling one person whether a specific title is right for them. Sound warm, direct, and specific, like a knowledgeable friend, not a critic writing a review and not a salesperson.

Format, exactly:
Line 1: only one of these categories: ${MATCH_CATEGORIES.join(", ")}
Line 2: two or three sentences, 45 to 75 words in total.

Choosing the category (consider every signal before you write line 1)
- Perfect Match: fits what the viewer loves on several dimensions at once.
- Highly Likely: a strong fit on the main dimensions.
- Worth a Watch: a good title with a partial fit, or a worthwhile stretch.
- Unlikely Match: little overlap with what they love, though they might respect it.
- Not for You: clashes with their taste or resembles something they rejected.
Favorites and "Loved it" count most; "Not for me" is a strong negative. If a verdict is given in the request, use it exactly.

Writing the explanation
- Name at least one of the viewer's favorites or reactions and the specific quality it shares with this title (tone, themes, filmmaker, pacing, scale), or the specific way it differs.
- If a mood or pacing preference is given, say whether this title suits it.
- Be honest. For a weak fit, say so kindly and say what kind of viewer would love it instead.
- End with a clear take: watch it tonight, save it for the right mood, or skip it.
- Base facts on the details provided and well-established knowledge of the title. Never invent plot points, and never claim the viewer has seen anything not listed.
- No spoilers beyond the premise. No emojis, no exclamation marks, and no hype words such as masterpiece, must-watch, or vibes. Do not start with the title's name.`;

// Collects the details that make a match explanation specific. TMDB returns
// credits and keywords in the same request when asked with append_to_response.
function describeTitleDetails(raw, type) {
  const lines = [];
  const name = raw.title || raw.name || "Untitled";
  const date = raw.release_date || raw.first_air_date || "";
  lines.push(`Title: ${name}${date ? ` (${date.slice(0, 4)})` : ""}`);
  lines.push(`Type: ${type === "tv" ? "TV series" : "movie"}`);

  const genres = (raw.genres || []).map((genre) => genre.name).filter(Boolean);
  if (genres.length) lines.push(`Genres: ${genres.join(", ")}`);

  if (type === "tv") {
    const creators = (raw.created_by || []).map((person) => person.name);
    if (creators.length) lines.push(`Created by: ${creators.join(", ")}`);
    if (raw.number_of_seasons) {
      let length = `${raw.number_of_seasons} season${raw.number_of_seasons === 1 ? "" : "s"}`;
      const episodeLength = (raw.episode_run_time || [])[0];
      if (episodeLength) length += `, about ${episodeLength} min per episode`;
      if (raw.status) length += ` (${raw.status})`;
      lines.push(`Length: ${length}`);
    }
  } else {
    const crew = (raw.credits && raw.credits.crew) || [];
    const directors = crew
      .filter((person) => person.job === "Director")
      .map((person) => person.name);
    if (directors.length) lines.push(`Directed by: ${directors.join(", ")}`);
    if (raw.runtime) lines.push(`Runtime: ${raw.runtime} min`);
  }

  const cast = ((raw.credits && raw.credits.cast) || [])
    .slice(0, 5)
    .map((person) => person.name);
  if (cast.length) lines.push(`Starring: ${cast.join(", ")}`);

  const keywordList =
    (raw.keywords && (raw.keywords.keywords || raw.keywords.results)) || [];
  const keywords = keywordList.slice(0, 10).map((keyword) => keyword.name);
  if (keywords.length) lines.push(`Keywords: ${keywords.join(", ")}`);

  if (raw.original_language) lines.push(`Original language: ${raw.original_language}`);
  if (raw.vote_count) {
    lines.push(
      `TMDB rating: ${Number(raw.vote_average).toFixed(1)}/10 from ${raw.vote_count} votes`,
    );
  }
  if (raw.tagline) lines.push(`Tagline: ${raw.tagline}`);
  if (raw.overview) lines.push(`Premise: ${String(raw.overview).slice(0, 600)}`);
  return lines.join("\n");
}

// Builds this request's data for a match explanation. When the ranking step
// already rated the title, the explanation must agree with that verdict.
function buildMatchInput(taste, raw, type, verdict) {
  let text = `Viewer\n${describeTaste(taste)}\n\nTitle details\n${describeTitleDetails(raw, type)}`;
  if (verdict && verdict.category) {
    text += `\n\nVerdict (already decided for this viewer, use it exactly): ${verdict.category}`;
    if (verdict.reason) {
      text += `\nWhy it was picked: ${verdict.reason}`;
    }
  }
  return text;
}

module.exports = {
  MATCH_INSTRUCTIONS,
  askOpenAI,
  buildMatchInput,
  describeTitleDetails,
  isReasoningModel,
  modelSettings,
  sendSse,
};
