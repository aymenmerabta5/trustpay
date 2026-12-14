/**
 * Validate and preview the merged i18n catalogs (base + feature fragments).
 *
 * Usage (from the repository root):
 *   bun apps/web/scripts/merge-messages.ts
 * or from `apps/web`:
 *   bun scripts/merge-messages.ts
 *
 * For every locale (en, fr, ar) this script:
 *   1. loads the base catalog from `messages/<locale>.json`,
 *   2. deep-merges `src/features/<feature>/i18n/<locale>.json` fragments,
 *   3. checks that the merged catalogs have identical key sets across locales,
 *   4. checks that every feature ships the same fragment keys in all locales.
 *
 * It never writes catalog files; merging happens at request time in
 * `src/i18n/request.ts` (see `src/i18n/merge-feature-messages.ts`).
 * Exits non-zero when a fragment is invalid JSON or key parity fails.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  deepMergeMessages,
  loadFeatureFragments,
  type MessageCatalog,
} from "../src/i18n/merge-feature-messages";

const locales = ["en", "fr", "ar"] as const;
type Locale = (typeof locales)[number];

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function flattenKeys(catalog: MessageCatalog, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(catalog)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      keys.push(...flattenKeys(value as MessageCatalog, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

function loadBaseCatalog(locale: Locale): MessageCatalog {
  const path = join(webRoot, "messages", `${locale}.json`);
  const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Base catalog at ${path} is not a JSON object.`);
  }
  return parsed as MessageCatalog;
}

let failed = false;
const mergedByLocale = new Map<Locale, MessageCatalog>();
const fragmentKeysByFeature = new Map<string, Map<Locale, string[]>>();

for (const locale of locales) {
  let merged = loadBaseCatalog(locale);
  const fragments = loadFeatureFragments(locale, [join(webRoot, "src", "features")]);
  for (const fragment of fragments) {
    merged = deepMergeMessages(merged, fragment.catalog);
    const perLocale = fragmentKeysByFeature.get(fragment.feature) ?? new Map();
    perLocale.set(locale, flattenKeys(fragment.catalog));
    fragmentKeysByFeature.set(fragment.feature, perLocale);
  }
  mergedByLocale.set(locale, merged);
  const totalKeys = flattenKeys(merged).length;
  console.log(
    `${locale}: base + ${fragments.length} fragment(s) [${fragments
      .map((f) => f.feature)
      .join(", ")}] -> ${totalKeys} keys`,
  );
}

// Cross-locale parity of the merged catalogs (base catalogs are known to be
// in parity; a new fragment key in one locale only must fail here).
const referenceKeys = flattenKeys(mergedByLocale.get("en") ?? {});
for (const locale of locales) {
  const keys = flattenKeys(mergedByLocale.get(locale) ?? {});
  const missing = referenceKeys.filter((key) => !keys.includes(key));
  const extra = keys.filter((key) => !referenceKeys.includes(key));
  if (missing.length > 0 || extra.length > 0) {
    failed = true;
    console.error(`${locale}: merged-catalog key parity failed`);
    for (const key of missing.slice(0, 20)) console.error(`  missing: ${key}`);
    for (const key of extra.slice(0, 20)) console.error(`  extra:   ${key}`);
  }
}

// Per-feature fragment parity: same feature must ship en/fr/ar with same keys.
for (const [feature, perLocale] of fragmentKeysByFeature) {
  const present = locales.filter((locale) => perLocale.has(locale));
  if (present.length !== locales.length) {
    failed = true;
    console.error(
      `${feature}: fragment locales incomplete (found: ${present.join(", ") || "none"})`,
    );
    continue;
  }
  const [first, ...rest] = locales.map((locale) => perLocale.get(locale) ?? []);
  for (const keys of rest) {
    if (JSON.stringify(keys) !== JSON.stringify(first)) {
      failed = true;
      console.error(`${feature}: fragment key parity failed across locales`);
    }
  }
}

if (failed) {
  console.error("merge-messages: FAILED");
  process.exit(1);
}
console.log("merge-messages: OK");
