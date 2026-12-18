import { useRef, useState } from "react";
import { postJson } from "../api";
import { key } from "../utils";

// Requests ranked recommendation rows for the viewer's taste.
export function useRecommendations(tasteStore, onError) {
  const [rows, setRows] = useState([]);
  const [isBusy, setIsBusy] = useState(false);
  const nextPage = useRef(1);
  const hasRequested = useRef(false);

  async function request() {
    if (isBusy) return;
    hasRequested.current = true;
    setIsBusy(true);
    onError("");
    try {
      const data = await postJson("/api/recommend", {
        ...tasteStore.payload(),
        exclude: tasteStore.taste.history,
        page: nextPage.current,
      });
      const newRows = Array.isArray(data.rows) ? data.rows : [];
      setRows(newRows);
      tasteStore.rememberRecommended(newRows.flatMap((row) => row.items.map(key)));
      // Later batches read further into TMDB's recommendations.
      nextPage.current = nextPage.current >= 29 ? 1 : nextPage.current + 2;
    } catch (error) {
      onError(error.message);
    } finally {
      setIsBusy(false);
    }
  }

  return {
    rows,
    isBusy,
    request,
    // Requests a first batch unless one was already requested.
    requestIfNeeded() {
      if (!hasRequested.current && !rows.length) request();
    },
    // Clears the rows so the next visit to Discover requests fresh picks.
    reset() {
      hasRequested.current = false;
      setRows([]);
    },
  };
}
