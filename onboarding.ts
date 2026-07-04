// First-run intro flag. A single boolean in AsyncStorage marks whether the
// onboarding slides have been dismissed, so they show once on a fresh install
// and can be replayed on demand from Settings. Kept tiny and separate so App
// only imports the two helpers it needs.
import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "aqua_app.onboardingSeen";

// True once the user has finished or skipped the intro. Defaults to false (show
// it) on a fresh install or any read error.
export async function loadOnboardingSeen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(STORAGE_KEY)) === "true";
  } catch {
    return false;
  }
}

export async function markOnboardingSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, "true");
  } catch {
    // Ignore write errors; the in-memory dismissal still applies this session.
  }
}
