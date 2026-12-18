import { useEffect, useRef, useState } from "react";
import { readServerEvents } from "../api";

// Explains how one title fits the viewer, streaming the text as it arrives.
export function useMatchStream(tasteStore, onError) {
  const [title, setTitle] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const controllerRef = useRef(null);

  // Cancels an unfinished explanation if the app is removed from the page.
  useEffect(() => () => controllerRef.current?.abort(), []);

  async function analyze(nextTitle) {
    // Cancel the previous explanation so it cannot appear under this title.
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    // A recommended title keeps its ranked verdict, so both pages agree.
    const knownCategory = nextTitle.category || null;
    setTitle(nextTitle);
    setAnalysis({ category: knownCategory, reason: "" });
    setIsBusy(true);

    try {
      const requestData = {
        ...tasteStore.payload(),
        title: { id: nextTitle.id, type: nextTitle.type },
      };
      if (knownCategory) {
        requestData.verdict = { category: knownCategory, reason: nextTitle.reason };
      }
      const response = await fetch("/api/match/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestData),
        signal: controller.signal,
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw Error(data.error || "Match analysis failed.");
      }

      await readServerEvents(response, (type, data) => {
        if (type === "category" && !knownCategory) {
          setAnalysis((current) => ({ ...current, category: data.category }));
        }
        if (type === "delta") {
          setAnalysis((current) => ({ ...current, reason: current.reason + data.text }));
        }
        if (type === "error") {
          throw Error(data.error || "Match analysis failed.");
        }
      });
    } catch (error) {
      // Aborting is expected when another title is selected.
      if (error.name !== "AbortError") onError(error.message);
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setIsBusy(false);
      }
    }
  }

  // Leaves no title selected, for a plain search page.
  function clear() {
    controllerRef.current?.abort();
    setTitle(null);
    setAnalysis(null);
    setIsBusy(false);
  }

  return { title, analysis, isBusy, analyze, clear };
}
