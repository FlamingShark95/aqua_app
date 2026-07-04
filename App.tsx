import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { TankProvider } from "./TankContext";
import { UnitProvider } from "./UnitContext";
import { MaintenanceProvider } from "./MaintenanceContext";
import { FavoritesProvider } from "./FavoritesContext";
import { CompareProvider } from "./CompareContext";
import { NavProvider, Suggestion } from "./NavContext";
import { Fish } from "./fishData";
import { Plant } from "./plantData";
import { COLORS } from "./fishDisplay";
import TanksScreen from "./TanksScreen";
import SearchScreen from "./SearchScreen";
import PlantsScreen from "./PlantsScreen";
import CareScreen from "./CareScreen";
import SettingsScreen from "./SettingsScreen";
import FishDetailScreen from "./FishDetailScreen";
import PlantDetailScreen from "./PlantDetailScreen";
import TankMaintenanceScreen from "./TankMaintenanceScreen";
import CompareScreen from "./CompareScreen";
import { CompareBar } from "./CompareBar";
import TankWizardScreen from "./TankWizardScreen";
import OnboardingScreen from "./OnboardingScreen";
import { loadOnboardingSeen, markOnboardingSeen } from "./onboarding";

type Tab = "tanks" | "fish" | "plants" | "care" | "settings";

const TABS: { id: Tab; label: string }[] = [
  { id: "tanks", label: "Tanks" },
  { id: "fish", label: "Fish" },
  { id: "plants", label: "Plants" },
  { id: "care", label: "Care" },
  { id: "settings", label: "Settings" },
];

export default function App() {
  const [tab, setTab] = useState<Tab>("tanks");
  // The open fish/plant detail, if any. Owned here (not inside a tab) so it
  // can be opened from anywhere and shown as an overlay over the current tab.
  // At most one is open at a time.
  const [selectedFish, setSelectedFish] = useState<Fish | null>(null);
  const [selectedPlant, setSelectedPlant] = useState<Plant | null>(null);
  // The open tank-maintenance overlay, if any (by tank id).
  const [careTankId, setCareTankId] = useState<string | null>(null);
  // Whether the fish comparison overlay is open.
  const [compareOpen, setCompareOpen] = useState(false);
  // Whether the guided tank-setup wizard overlay is open.
  const [wizardOpen, setWizardOpen] = useState(false);
  // First-run intro: shown once (until dismissed) on a fresh install, replayable
  // from Settings. Stays hidden until the saved flag loads, to avoid a flash.
  const [onboardingVisible, setOnboardingVisible] = useState(false);
  // Pending "suggest fish for tank X" request, consumed by SearchScreen.
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);

  useEffect(() => {
    loadOnboardingSeen().then((seen) => {
      if (!seen) setOnboardingVisible(true);
    });
  }, []);

  const dismissOnboarding = useCallback(() => {
    setOnboardingVisible(false);
    markOnboardingSeen();
  }, []);
  const openOnboarding = useCallback(() => setOnboardingVisible(true), []);

  const closeDetails = () => {
    setSelectedFish(null);
    setSelectedPlant(null);
    setCareTankId(null);
    setCompareOpen(false);
    setWizardOpen(false);
  };

  // Switching tabs also dismisses an open detail.
  const goTab = (next: Tab) => {
    closeDetails();
    setTab(next);
  };

  const openFish = useCallback((fish: Fish | null) => {
    setSelectedPlant(null);
    setCareTankId(null);
    setSelectedFish(fish);
  }, []);

  const openPlant = useCallback((plant: Plant | null) => {
    setSelectedFish(null);
    setCareTankId(null);
    setSelectedPlant(plant);
  }, []);

  const openTankCare = useCallback((tankId: string) => {
    setSelectedFish(null);
    setSelectedPlant(null);
    setCareTankId(tankId);
  }, []);

  const openCompare = useCallback(() => setCompareOpen(true), []);
  const openTankWizard = useCallback(() => setWizardOpen(true), []);

  const suggestFishForTank = useCallback((tankId: string) => {
    setSelectedFish(null);
    setSelectedPlant(null);
    setSuggestion((prev) => ({ tankId, key: (prev?.key ?? 0) + 1 }));
    setTab("fish");
  }, []);

  return (
    <UnitProvider>
      <TankProvider>
        <MaintenanceProvider>
          <FavoritesProvider>
          <CompareProvider>
          <NavProvider
            openFish={openFish}
            openPlant={openPlant}
            suggestFishForTank={suggestFishForTank}
            openTankCare={openTankCare}
            openCompare={openCompare}
            openTankWizard={openTankWizard}
            openOnboarding={openOnboarding}
            suggestion={suggestion}
          >
          <View style={styles.app}>
            <View style={styles.body}>
              {tab === "tanks" ? (
                <TanksScreen />
              ) : tab === "fish" ? (
                <SearchScreen />
              ) : tab === "plants" ? (
                <PlantsScreen />
              ) : tab === "care" ? (
                <CareScreen />
              ) : (
                <SettingsScreen />
              )}
              {/* Floating compare bar, over the list tabs. Rendered before the
                  detail overlays so their absoluteFill covers it. */}
              <CompareBar />
              {selectedFish && (
                <View style={StyleSheet.absoluteFill}>
                  <FishDetailScreen
                    fish={selectedFish}
                    onBack={() => setSelectedFish(null)}
                  />
                </View>
              )}
              {selectedPlant && (
                <View style={StyleSheet.absoluteFill}>
                  <PlantDetailScreen
                    plant={selectedPlant}
                    onBack={() => setSelectedPlant(null)}
                  />
                </View>
              )}
              {careTankId && (
                <View style={StyleSheet.absoluteFill}>
                  <TankMaintenanceScreen
                    tankId={careTankId}
                    onBack={() => setCareTankId(null)}
                  />
                </View>
              )}
              {compareOpen && (
                <View style={StyleSheet.absoluteFill}>
                  <CompareScreen onBack={() => setCompareOpen(false)} />
                </View>
              )}
              {wizardOpen && (
                <View style={StyleSheet.absoluteFill}>
                  <TankWizardScreen onBack={() => setWizardOpen(false)} />
                </View>
              )}
            </View>

            <View style={styles.tabBar}>
              {TABS.map((t) => (
                <Pressable
                  key={t.id}
                  style={styles.tab}
                  onPress={() => goTab(t.id)}
                >
                  <Text
                    style={[
                      styles.tabText,
                      tab === t.id && styles.tabTextActive,
                    ]}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* First-run intro, over everything including the tab bar. */}
            {onboardingVisible && (
              <View style={StyleSheet.absoluteFill}>
                <OnboardingScreen onDone={dismissOnboarding} />
              </View>
            )}
          </View>
          </NavProvider>
          </CompareProvider>
          </FavoritesProvider>
        </MaintenanceProvider>
      </TankProvider>
    </UnitProvider>
  );
}

const styles = StyleSheet.create({
  app: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: COLORS.surface,
    backgroundColor: COLORS.bgDeep,
    paddingTop: 10,
    paddingBottom: 28,
  },
  tab: {
    flex: 1,
    alignItems: "center",
  },
  tabText: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: "bold",
  },
  tabTextActive: {
    color: "white",
  },
});
