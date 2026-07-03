import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

// The fish-comparison selection: a small, ordered set of fish ids the user is
// stacking up to compare side-by-side. Ephemeral (session-only, no AsyncStorage)
// — a comparison is a transient "which of these should I get?" question, not
// something to persist across launches. Capped so the comparison table stays
// readable on a phone.

export const MAX_COMPARE = 3;

type CompareContextValue = {
  ids: string[];
  has: (id: string) => boolean;
  // Add if absent (and not full), remove if present. Returns nothing; callers
  // read `canAdd`/`has` to reflect state.
  toggle: (id: string) => void;
  remove: (id: string) => void;
  clear: () => void;
  count: number;
  canAdd: boolean; // room for at least one more
};

const CompareContext = createContext<CompareContextValue | null>(null);

export function CompareProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>([]);

  const toggle = useCallback((id: string) => {
    setIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE) return prev; // full — ignore
      return [...prev, id];
    });
  }, []);

  const remove = useCallback(
    (id: string) => setIds((prev) => prev.filter((x) => x !== id)),
    []
  );

  const clear = useCallback(() => setIds([]), []);

  const value = useMemo<CompareContextValue>(
    () => ({
      ids,
      has: (id: string) => ids.includes(id),
      toggle,
      remove,
      clear,
      count: ids.length,
      canAdd: ids.length < MAX_COMPARE,
    }),
    [ids, toggle, remove, clear]
  );

  return (
    <CompareContext.Provider value={value}>{children}</CompareContext.Provider>
  );
}

export function useCompare(): CompareContextValue {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error("useCompare must be used inside a <CompareProvider>");
  return ctx;
}
