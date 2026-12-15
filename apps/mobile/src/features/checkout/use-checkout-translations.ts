"use client";

import { useCallback } from "react";
import { usePlatformI18n, type Locale } from "@/lib/i18n";
import en from "./messages/en.json";
import fr from "./messages/fr.json";
import ar from "./messages/ar.json";

/**
 * Feature-local translator over the shipped fragment JSONs. The shared
 * mobile catalogs must not be edited by slices; A12 folds these fragments
 * into the shared catalog at integration checkpoints.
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
  return template.replace(
    /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}|\{([a-zA-Z0-9_.-]+)\}/g,
    (match, a, b) => {
      const name = (a ?? b) as string;
      const value = params[name];
      return value === undefined || value === null ? match : String(value);
    },
  );
}

export function useCheckoutT(): (key: string, params?: Record<string, string | number>) => string {
  const { locale } = usePlatformI18n();
  return useCallback(
    (key: string, params?: Record<string, string | number>) =>
      interpolate(
        lookup(catalogs[locale], `checkout.${key}`) ?? lookup(en, `checkout.${key}`) ?? key,
        params,
      ),
    [locale],
  );
}
