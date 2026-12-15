"use client";

import { useCallback } from "react";
import { usePlatformI18n, type Locale } from "@/lib/i18n";
import en from "./messages/en.json";
import fr from "./messages/fr.json";
import ar from "./messages/ar.json";

/**
 * Feature-local translator for the safety section. The shared mobile catalog
 * must not be edited by slices, so the fragment JSONs are read directly (the
 * same convention as the checkout feature).
 */
const catalogs: Record<Locale, unknown> = { en, fr, ar };

function lookup(catalog: unknown, key: string): string | null {
  let node: unknown = catalog;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return null;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : null;
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined || value === null ? match : String(value);
  });
}

export type SafetyTranslate = (key: string, params?: Record<string, string | number>) => string;

export function useSafetyT(): SafetyTranslate {
  const { locale } = usePlatformI18n();
  return useCallback(
    (key: string, params?: Record<string, string | number>) =>
      interpolate(
        lookup(catalogs[locale], `settingsSafety.${key}`) ??
          lookup(en, `settingsSafety.${key}`) ??
          key,
        params,
      ),
    [locale],
  );
}
