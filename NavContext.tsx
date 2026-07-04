import { createContext, ReactNode, useContext, useMemo } from "react";
import { Fish } from "./fishData";
import { Plant } from "./plantData";

// Lightweight navigation context so any screen (e.g. a tank card) can open a
// fish's detail page, which App renders as an overlay. Keeps the detail out of
// any single tab so it's reachable from everywhere.

// A pending "suggest fish for this tank" jump. `key` increments per request so
// SearchScreen can react to repeat taps for the same tank.
export type Suggestion = { tankId: string; key: number };

type NavValue = {
  openFish: (fish: Fish) => void;
  openPlant: (plant: Plant) => void;
  // Jump to the Fish tab set up to recommend fish for this tank.
  suggestFishForTank: (tankId: string) => void;
  // Open a tank's maintenance screen (rendered as an overlay, like the details).
  openTankCare: (tankId: string) => void;
  // Open the fish comparison overlay for the current compare selection.
  openCompare: () => void;
  // Open the guided tank-setup wizard overlay.
  openTankWizard: () => void;
  // Replay the first-run onboarding intro (from Settings).
  openOnboarding: () => void;
  suggestion: Suggestion | null;
};

const NavContext = createContext<NavValue | null>(null);

export function NavProvider({
  openFish,
  openPlant,
  suggestFishForTank,
  openTankCare,
  openCompare,
  openTankWizard,
  openOnboarding,
  suggestion,
  children,
}: {
  openFish: (fish: Fish) => void;
  openPlant: (plant: Plant) => void;
  suggestFishForTank: (tankId: string) => void;
  openTankCare: (tankId: string) => void;
  openCompare: () => void;
  openTankWizard: () => void;
  openOnboarding: () => void;
  suggestion: Suggestion | null;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({
      openFish,
      openPlant,
      suggestFishForTank,
      openTankCare,
      openCompare,
      openTankWizard,
      openOnboarding,
      suggestion,
    }),
    [
      openFish,
      openPlant,
      suggestFishForTank,
      openTankCare,
      openCompare,
      openTankWizard,
      openOnboarding,
      suggestion,
    ]
  );
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export function useNav(): NavValue {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error("useNav must be used inside a <NavProvider>");
  return ctx;
}
