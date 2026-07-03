import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

// A tiny persisted "recent searches" list, one per storage key (the Fish and
// Plants tabs keep separate histories). Kept as a hook rather than a context
// since nothing outside the owning screen needs it. Same load-once /
// gate-then-debounce-save shape as the app's contexts.

const MAX_RECENTS = 8;
// Don't remember 1-character noise; a real search term is at least 2 chars.
const MIN_LENGTH = 2;

export function useRecentSearches(storageKey: string) {
  const [recents, setRecents] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (!alive || !raw) return;
        const saved = JSON.parse(raw) as unknown;
        if (Array.isArray(saved)) {
          setRecents(saved.filter((x): x is string => typeof x === "string"));
        }
      })
      .catch(() => {
        // Ignore read/parse errors and start with no history.
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [storageKey]);

  // Persist after load, debounced so recording on every result-open coalesces.
  const recentsRef = useRef(recents);
  recentsRef.current = recents;
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      AsyncStorage.setItem(storageKey, JSON.stringify(recentsRef.current)).catch(
        () => {
          // Ignore write errors; in-memory history still works this session.
        }
      );
    }, 400);
    return () => clearTimeout(timer);
  }, [recents, loaded, storageKey]);

  // Add a term to the front, de-duplicated case-insensitively, capped to MAX.
  const record = useCallback((raw: string) => {
    const term = raw.trim();
    if (term.length < MIN_LENGTH) return;
    setRecents((prev) => {
      const lower = term.toLowerCase();
      const deduped = prev.filter((t) => t.toLowerCase() !== lower);
      return [term, ...deduped].slice(0, MAX_RECENTS);
    });
  }, []);

  const remove = useCallback((term: string) => {
    setRecents((prev) => prev.filter((t) => t !== term));
  }, []);

  const clear = useCallback(() => setRecents([]), []);

  return { recents, record, remove, clear };
}
