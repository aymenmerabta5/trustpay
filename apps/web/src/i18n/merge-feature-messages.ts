import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Per-feature i18n fragment merging (Wave 0, TrustPay).
 *
 * Convention: a feature may ship `src/features/<feature>/i18n/{en,fr,ar}.json`
 * files whose top level is a message catalog fragment, e.g.
 * `{ "trustpayShell": { ... } }`. At request time the base catalog in
 * `apps/web/messages/<locale>.json` is deep-merged with every fragment for
 * that locale, in alphabetical feature order. On a key conflict the fragment
 * wins over the base catalog, and a later feature wins over an earlier one —
 * keep namespaces feature-scoped (one top-level namespace per feature) so
 * conflicts should not happen in practice.
 *
 * Discovery is filesystem-based (`features/<feature>/i18n/<locale>.json`),
 * which works for the self-hosted Bun/Next runtime where the source tree is
 * present. Nothing is cached, so a new fragment is picked up on the next
 * request in dev. `apps/web/scripts/merge-messages.ts` validates the same
 * fragments and locale key parity outside a request.
 */

export type MessageCatalog = Record<string, unknown>;

export interface FeatureFragmentFile {
  feature: string;
  locale: string;
  path: string;
  catalog: MessageCatalog;
}

function isPlainObject(value: unknown): value is MessageCatalog {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Deep-merge `fragment` onto `base` without mutating either input. */
export function deepMergeMessages(base: MessageCatalog, fragment: MessageCatalog): MessageCatalog {
  const merged: MessageCatalog = { ...base };
  for (const [key, value] of Object.entries(fragment)) {
    const baseValue = merged[key];
    merged[key] =
      isPlainObject(baseValue) && isPlainObject(value)
        ? deepMergeMessages(baseValue, value)
        : value;
  }
  return merged;
}

function featureRoots(): string[] {
  const roots = new Set<string>();
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    // src/i18n -> src/features
    roots.add(resolve(here, "..", "features"));
  } catch {
    // import.meta.url unavailable (bundled runtimes); cwd candidates below apply.
  }
  roots.add(resolve(process.cwd(), "src", "features"));
  roots.add(resolve(process.cwd(), "apps", "web", "src", "features"));
  return [...roots].filter((root) => existsSync(root));
}

/** Locate `features/<feature>/i18n/<locale>.json` files, sorted by feature. */
export function findFeatureFragmentFiles(
  locale: string,
  roots: readonly string[] = featureRoots(),
): string[] {
  const files = new Set<string>();
  for (const root of roots) {
    let entries: string[];
    try {
      entries = readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
    } catch {
      continue;
    }
    for (const feature of entries) {
      const candidate = resolve(join(root, feature, "i18n", `${locale}.json`));
      if (existsSync(candidate)) files.add(candidate);
    }
  }
  return [...files].sort();
}

function parseFragmentFile(path: string, locale: string): FeatureFragmentFile {
  const feature = path.split(/[\\/]/).at(-3) ?? "unknown";
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch (error) {
    throw new Error(
      `Invalid i18n fragment for locale "${locale}" at ${path}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  if (!isPlainObject(parsed)) {
    throw new Error(
      `Invalid i18n fragment for locale "${locale}" at ${path}: expected a JSON object at the top level.`,
    );
  }
  return { feature, locale, path, catalog: parsed };
}

/** Read and parse every feature fragment for `locale`, in merge order. */
export function loadFeatureFragments(
  locale: string,
  roots?: readonly string[],
): FeatureFragmentFile[] {
  const files = roots ? findFeatureFragmentFiles(locale, roots) : findFeatureFragmentFiles(locale);
  return files.map((path) => parseFragmentFile(path, locale));
}

/** Deep-merge all feature fragments for `locale` onto the base catalog. */
export function mergeCatalogWithFeatureFragments<T extends MessageCatalog>(
  base: T,
  locale: string,
): T {
  let merged: MessageCatalog = base;
  for (const fragment of loadFeatureFragments(locale)) {
    merged = deepMergeMessages(merged, fragment.catalog);
  }
  return merged as T;
}
