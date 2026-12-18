// Small helpers for talking to the ReelMatch server.

// Sends a request and returns its JSON response, or throws the server's error.
export async function requestJson(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // A response that is not JSON is treated as empty.
  }
  if (!response.ok) {
    throw Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

// Sends JSON data to a server route.
export function postJson(url, data, options) {
  return requestJson(url, {
    ...options,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

// Reads a Server-Sent Events response, calling onEvent(type, data) for each
// event as it arrives. Events are separated by a blank line, and network
// chunks can split an event, so unfinished text waits for the next chunk.
export async function readServerEvents(response, onEvent) {
  if (!response.body) {
    throw Error("Streaming is not supported by this browser.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  function handle(block) {
    let type = "message";
    let data = null;
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) type = line.slice(6).trim();
      if (line.startsWith("data:")) data = JSON.parse(line.slice(5));
    }
    if (data) onEvent(type, data);
  }

  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop();
    blocks.forEach(handle);
    if (done) break;
  }
  if (buffer.trim()) handle(buffer);
}
