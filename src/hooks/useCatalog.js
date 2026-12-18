import { useEffect, useState } from "react";
import { requestJson } from "../api";

// Loads the browsable collections (Popular Movies, Comedy, ...) once.
export function useLibraryRows(onError) {
  const [rows, setRows] = useState([]);
  const [isBusy, setIsBusy] = useState(true);

  useEffect(() => {
    requestJson("/api/discovery")
      .then((data) => setRows(Array.isArray(data.rows) ? data.rows : []))
      .catch((error) => onError(error.message))
      .finally(() => setIsBusy(false));
  }, [onError]);

  return { rows, isBusy };
}

// Searches TMDB titles as the user types, waiting for a short pause first.
export function useTitleSearch(onError) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (query.trim().length < 2) {
      // oxlint-disable-next-line react/set-state-in-effect
      setResults([]);
      // oxlint-disable-next-line react/set-state-in-effect
      setIsBusy(false);
      return;
    }

    // A newer query aborts this one, so an old response never replaces newer results.
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsBusy(true);
      try {
        const data = await requestJson(
          `/api/search?query=${encodeURIComponent(query)}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setResults(Array.isArray(data) ? data : []);
        onError("");
      } catch (error) {
        if (error.name !== "AbortError") onError(error.message);
      } finally {
        if (!controller.signal.aborted) setIsBusy(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, onError]);

  return { query, setQuery, results, isBusy };
}
