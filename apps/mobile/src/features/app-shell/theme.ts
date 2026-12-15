/**
 * Pure shell appearance model. The menu offers the same three choices as the
 * web theme toggle (system/light/dark); Uniwind resolves them to the semantic
 * light/dark token sets from `@repo/ui`.
 */

export const SHELL_THEMES = ["system", "light", "dark"] as const;
export type ShellTheme = (typeof SHELL_THEMES)[number];

export const SHELL_THEME_STORAGE_KEY = "trustpay:theme";

export function isShellTheme(value: unknown): value is ShellTheme {
  return typeof value === "string" && SHELL_THEMES.some((theme) => theme === value);
}

/** Resolved color scheme -> expo-status-bar style (light content on dark). */
export function statusBarStyleFor(scheme: "light" | "dark"): "light" | "dark" {
  return scheme === "dark" ? "light" : "dark";
}
