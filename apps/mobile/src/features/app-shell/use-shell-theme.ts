import { useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Uniwind, useUniwind } from "uniwind";
import { isShellTheme, SHELL_THEME_STORAGE_KEY, type ShellTheme } from "./theme";

/**
 * Appearance workflow for the shell: reads the resolved Uniwind theme,
 * exposes the user's selection, and persists explicit choices. Uniwind also
 * syncs the native Appearance so system chrome follows the choice.
 */
export function useShellTheme(): {
  theme: ShellTheme;
  resolvedTheme: "light" | "dark";
  setTheme: (next: ShellTheme) => void;
} {
  const { theme: resolved, hasAdaptiveThemes } = useUniwind();
  const resolvedTheme: "light" | "dark" = resolved === "dark" ? "dark" : "light";
  const theme: ShellTheme = hasAdaptiveThemes ? "system" : resolvedTheme;
  const setTheme = (next: ShellTheme): void => {
    Uniwind.setTheme(next);
    void AsyncStorage.setItem(SHELL_THEME_STORAGE_KEY, next).catch(() => undefined);
  };
  return { theme, resolvedTheme, setTheme };
}

/** Restore the persisted appearance once, before the user picks another. */
export function useApplyStoredShellTheme(): void {
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(SHELL_THEME_STORAGE_KEY)
      .then((stored) => {
        if (active && isShellTheme(stored)) Uniwind.setTheme(stored);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
}
