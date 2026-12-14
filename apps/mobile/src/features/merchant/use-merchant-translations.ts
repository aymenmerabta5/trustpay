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

export function useMerchantT(): (key: string) => string {
  const { locale } = usePlatformI18n();
  return useCallback(
    (key: string) =>
      lookup(catalogs[locale], `merchantMobile.${key}`) ??
      lookup(en, `merchantMobile.${key}`) ??
      key,
    [locale],
  );
}

export type MerchantTranslator = ReturnType<typeof useMerchantT>;
