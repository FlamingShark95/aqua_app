import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Favorites / wishlist. Stores just the ids of favorited fish and plants — the
// full catalog entries are resolved via FISH_BY_ID / PLANTS_BY_ID as needed, so
// (like tank stock) a catalog fix applies to a favorited item immediately.
// Persisted to `aqua_app.favorites`. Same load-once / gate-then-debounce-save
// pattern as TankContext and MaintenanceContext.

const STORAGE_KEY = "aqua_app.favorites";

type Saved = { fish: string[]; plants: string[] };

type FavoritesContextValue = {
  isFavoriteFish: (id: string) => boolean;
  isFavoritePlant: (id: string) => boolean;
  toggleFavoriteFish: (id: string) => void;
  toggleFavoritePlant: (id: string) => void;
  favoriteFishIds: Set<string>;
  favoritePlantIds: Set<string>;
  favoriteFishCount: number;
  favoritePlantCount: number;
};

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

// Toggle one id in a Set immutably (new Set so React sees a changed reference).
function toggleInSet(set: Set<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [fish, setFish] = useState<Set<string>>(new Set());
  const [plants, setPlants] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as Partial<Saved>;
        if (Array.isArray(saved.fish)) setFish(new Set(saved.fish));
        if (Array.isArray(saved.plants)) setPlants(new Set(saved.plants));
      })
      .catch(() => {
        // Ignore read/parse errors and start with no favorites.
      })
      .finally(() => setLoaded(true));
  }, []);

  // Persist after load, debounced to coalesce rapid toggles.
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      const payload: Saved = { fish: [...fish], plants: [...plants] };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload)).catch(() => {
        // Ignore write errors; in-memory favorites still work this session.
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [fish, plants, loaded]);

  const toggleFavoriteFish = useCallback(
    (id: string) => setFish((prev) => toggleInSet(prev, id)),
    []
  );
  const toggleFavoritePlant = useCallback(
    (id: string) => setPlants((prev) => toggleInSet(prev, id)),
    []
  );
  const isFavoriteFish = useCallback((id: string) => fish.has(id), [fish]);
  const isFavoritePlant = useCallback((id: string) => plants.has(id), [plants]);

  const value = useMemo<FavoritesContextValue>(
    () => ({
      isFavoriteFish,
      isFavoritePlant,
      toggleFavoriteFish,
      toggleFavoritePlant,
      favoriteFishIds: fish,
      favoritePlantIds: plants,
      favoriteFishCount: fish.size,
      favoritePlantCount: plants.size,
    }),
    [
      isFavoriteFish,
      isFavoritePlant,
      toggleFavoriteFish,
      toggleFavoritePlant,
      fish,
      plants,
    ]
  );

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites(): FavoritesContextValue {
  const ctx = useContext(FavoritesContext);
  if (!ctx)
    throw new Error("useFavorites must be used inside a <FavoritesProvider>");
  return ctx;
}
