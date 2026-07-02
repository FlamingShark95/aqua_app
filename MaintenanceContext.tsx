import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  EMPTY_STORE,
  EMPTY_TANK_MAINTENANCE,
  JournalEntry,
  MaintenanceStore,
  MaintenanceTask,
  Reading,
  Supply,
  TankMaintenance,
} from "./maintenance";

// Persistence + mutations for tank maintenance data. Mirrors TankContext: load
// once on mount, gate saving until loaded, debounce writes. The pure logic
// (due-date math, ranges, chart math) lives in maintenance.ts so it stays
// Node-testable; this file only owns storage, ids, and state transitions.

const STORAGE_KEY = "aqua_app.maintenance";

// New reading/task/journal/supply payloads: the caller supplies everything
// except the generated id (and, for readings/journal, the timestamp).
type NewReading = Omit<Reading, "id" | "at"> & { at?: number };
type NewTask = Omit<MaintenanceTask, "id">;
type NewSupply = Omit<Supply, "id">;

type MaintenanceContextValue = {
  store: MaintenanceStore;
  forTank: (tankId: string) => TankMaintenance;
  supplies: Supply[];

  addReading: (tankId: string, reading: NewReading) => void;
  deleteReading: (tankId: string, readingId: string) => void;

  addTask: (tankId: string, task: NewTask) => void;
  updateTask: (
    tankId: string,
    taskId: string,
    patch: Partial<Omit<MaintenanceTask, "id">>
  ) => void;
  deleteTask: (tankId: string, taskId: string) => void;
  // Mark a task done now: stamps lastDoneAt, writes a journal entry, and draws
  // down a linked supply by one dose (if any).
  completeTask: (tankId: string, taskId: string) => void;

  addJournalEntry: (tankId: string, text: string) => void;
  deleteJournalEntry: (tankId: string, entryId: string) => void;

  addSupply: (supply: NewSupply) => void;
  updateSupply: (supplyId: string, patch: Partial<Omit<Supply, "id">>) => void;
  deleteSupply: (supplyId: string) => void;
};

const MaintenanceContext = createContext<MaintenanceContextValue | null>(null);

// Monotonic-ish unique id. Date.now()+counter avoids collisions within a tick;
// the counter is process-local, which is all we need for local storage keys.
let idCounter = 0;
function genId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

// Normalize any parsed blob into a valid store, so a partial/legacy save can't
// crash a screen that assumes byTank/supplies exist.
function coerceStore(raw: unknown): MaintenanceStore {
  if (!raw || typeof raw !== "object") return EMPTY_STORE;
  const obj = raw as Partial<MaintenanceStore>;
  const byTank: Record<string, TankMaintenance> = {};
  if (obj.byTank && typeof obj.byTank === "object") {
    for (const [tankId, tm] of Object.entries(obj.byTank)) {
      const t = tm as Partial<TankMaintenance>;
      byTank[tankId] = {
        readings: Array.isArray(t?.readings) ? t.readings : [],
        tasks: Array.isArray(t?.tasks) ? t.tasks : [],
        journal: Array.isArray(t?.journal) ? t.journal : [],
      };
    }
  }
  const supplies = Array.isArray(obj.supplies) ? obj.supplies : [];
  return { byTank, supplies };
}

export function MaintenanceProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<MaintenanceStore>(EMPTY_STORE);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setStore(coerceStore(JSON.parse(raw)));
      })
      .catch(() => {
        // Ignore read/parse errors and start empty.
      })
      .finally(() => setLoaded(true));
  }, []);

  // Debounced persist after load, matching TankContext's 400ms coalescing.
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(store)).catch(() => {
        // Ignore write errors; in-memory state still works this session.
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [store, loaded]);

  // Update one tank's maintenance sub-object, creating it if absent. The updater
  // receives the current (or empty) TankMaintenance and returns the next one.
  const mutateTank = useCallback(
    (tankId: string, fn: (tm: TankMaintenance) => TankMaintenance) => {
      setStore((prev) => {
        const current = prev.byTank[tankId] ?? EMPTY_TANK_MAINTENANCE;
        return {
          ...prev,
          byTank: { ...prev.byTank, [tankId]: fn(current) },
        };
      });
    },
    []
  );

  const forTank = useCallback(
    (tankId: string): TankMaintenance =>
      store.byTank[tankId] ?? EMPTY_TANK_MAINTENANCE,
    [store]
  );

  const addReading = useCallback(
    (tankId: string, reading: NewReading) => {
      const entry: Reading = {
        ...reading,
        id: genId("reading"),
        at: reading.at ?? Date.now(),
      };
      mutateTank(tankId, (tm) => ({ ...tm, readings: [...tm.readings, entry] }));
    },
    [mutateTank]
  );

  const deleteReading = useCallback(
    (tankId: string, readingId: string) => {
      mutateTank(tankId, (tm) => ({
        ...tm,
        readings: tm.readings.filter((r) => r.id !== readingId),
      }));
    },
    [mutateTank]
  );

  const addTask = useCallback(
    (tankId: string, task: NewTask) => {
      const entry: MaintenanceTask = { ...task, id: genId("task") };
      mutateTank(tankId, (tm) => ({ ...tm, tasks: [...tm.tasks, entry] }));
    },
    [mutateTank]
  );

  const updateTask = useCallback(
    (tankId: string, taskId: string, patch: Partial<Omit<MaintenanceTask, "id">>) => {
      mutateTank(tankId, (tm) => ({
        ...tm,
        tasks: tm.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
      }));
    },
    [mutateTank]
  );

  const deleteTask = useCallback(
    (tankId: string, taskId: string) => {
      mutateTank(tankId, (tm) => ({
        ...tm,
        tasks: tm.tasks.filter((t) => t.id !== taskId),
      }));
    },
    [mutateTank]
  );

  const completeTask = useCallback(
    (tankId: string, taskId: string) => {
      const now = Date.now();
      // Complete the task, append an auto journal entry, and (for dose tasks
      // linked to a supply) draw the supply down by one unit — all in one atomic
      // store update so a single re-render reflects every effect.
      setStore((prev) => {
        const tm = prev.byTank[tankId] ?? EMPTY_TANK_MAINTENANCE;
        const task = tm.tasks.find((t) => t.id === taskId);
        if (!task) return prev;

        const tasks = tm.tasks.map((t) =>
          t.id === taskId ? { ...t, lastDoneAt: now } : t
        );
        const label =
          task.kind === "dose" && task.doseAmount
            ? `${task.name} (${task.doseAmount})`
            : task.name;
        const journalEntry: JournalEntry = {
          id: genId("journal"),
          at: now,
          text: `Completed: ${label}`,
          taskId: task.id,
        };
        const journal = [...tm.journal, journalEntry];

        // Draw down a linked supply, if the task has one.
        let supplies = prev.supplies;
        if (task.supplyId) {
          supplies = prev.supplies.map((s) =>
            s.id === task.supplyId
              ? { ...s, quantity: Math.max(0, s.quantity - 1) }
              : s
          );
        }

        return {
          supplies,
          byTank: { ...prev.byTank, [tankId]: { ...tm, tasks, journal } },
        };
      });
    },
    []
  );

  const addJournalEntry = useCallback(
    (tankId: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const entry: JournalEntry = {
        id: genId("journal"),
        at: Date.now(),
        text: trimmed,
      };
      mutateTank(tankId, (tm) => ({ ...tm, journal: [...tm.journal, entry] }));
    },
    [mutateTank]
  );

  const deleteJournalEntry = useCallback(
    (tankId: string, entryId: string) => {
      mutateTank(tankId, (tm) => ({
        ...tm,
        journal: tm.journal.filter((e) => e.id !== entryId),
      }));
    },
    [mutateTank]
  );

  const addSupply = useCallback((supply: NewSupply) => {
    const entry: Supply = { ...supply, id: genId("supply") };
    setStore((prev) => ({ ...prev, supplies: [...prev.supplies, entry] }));
  }, []);

  const updateSupply = useCallback(
    (supplyId: string, patch: Partial<Omit<Supply, "id">>) => {
      setStore((prev) => ({
        ...prev,
        supplies: prev.supplies.map((s) =>
          s.id === supplyId ? { ...s, ...patch } : s
        ),
      }));
    },
    []
  );

  const deleteSupply = useCallback((supplyId: string) => {
    setStore((prev) => ({
      ...prev,
      // Also unlink the supply from any dose task that referenced it.
      supplies: prev.supplies.filter((s) => s.id !== supplyId),
      byTank: Object.fromEntries(
        Object.entries(prev.byTank).map(([tankId, tm]) => [
          tankId,
          {
            ...tm,
            tasks: tm.tasks.map((t) =>
              t.supplyId === supplyId ? { ...t, supplyId: undefined } : t
            ),
          },
        ])
      ),
    }));
  }, []);

  const value = useMemo<MaintenanceContextValue>(
    () => ({
      store,
      forTank,
      supplies: store.supplies,
      addReading,
      deleteReading,
      addTask,
      updateTask,
      deleteTask,
      completeTask,
      addJournalEntry,
      deleteJournalEntry,
      addSupply,
      updateSupply,
      deleteSupply,
    }),
    [
      store,
      forTank,
      addReading,
      deleteReading,
      addTask,
      updateTask,
      deleteTask,
      completeTask,
      addJournalEntry,
      deleteJournalEntry,
      addSupply,
      updateSupply,
      deleteSupply,
    ]
  );

  return (
    <MaintenanceContext.Provider value={value}>
      {children}
    </MaintenanceContext.Provider>
  );
}

export function useMaintenance(): MaintenanceContextValue {
  const ctx = useContext(MaintenanceContext);
  if (!ctx)
    throw new Error("useMaintenance must be used inside a <MaintenanceProvider>");
  return ctx;
}
