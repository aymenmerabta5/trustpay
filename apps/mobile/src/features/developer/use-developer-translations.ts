"use client";

import { useCallback } from "react";
import { usePlatformI18n, type Locale } from "@/lib/i18n";
import en from "./messages/en.json";
import fr from "./messages/fr.json";
import ar from "./messages/ar.json";

/**
 * Feature-local translator over the shipped fragment JSONs. The shared
 * mobile catalogs must not be edited by slices; the integrator folds
 * these fragments into the shared catalog at integration checkpoints.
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

export function useDeveloperT(): (key: string, values?: Record<string, string | number>) => string {
  const { locale } = usePlatformI18n();
  return useCallback(
    (key: string, values?: Record<string, string | number>) => {
      const template =
        lookup(catalogs[locale], `developer.${key}`) ?? lookup(en, `developer.${key}`) ?? key;
      if (!values) return template;
      return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (token, name: string) =>
        name in values ? String(values[name]) : token,
      );
    },
    [locale],
  );
}

export type DeveloperTranslator = ReturnType<typeof useDeveloperT>;
