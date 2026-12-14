/**
 * Validate (and optionally fold) mobile feature i18n fragments.
 *
 * Usage (from the repository root):
 *   bun apps/mobile/scripts/merge-messages.ts            # validate only
 *   bun apps/mobile/scripts/merge-messages.ts --write    # also fold into base catalogs
 *
 * Mobile slices ship fragments at `src/features/<slice>/messages/{en,fr,ar}.json`
 * (one top-level namespace per feature). Features without a `messages/` folder
 * are skipped — absence is tolerated because slices land independently.
 *
 * For every locale this script:
 *   1. loads the base catalog from `src/i18n/messages/<locale>.json`,
 *   2. deep-merges every feature fragment (alphabetical feature order;
 *      fragment wins on conflict — same semantics as the web merger),
 *   3. checks per-feature en/fr/ar key parity and merged cross-locale parity.
 *
 * Without `--write` it writes nothing: the app-shell and biometric fragments
 * are merged at runtime by `src/lib/i18n-model.ts`, and the integrator folds
 * the remaining slices' fragments into the base catalogs with `--write` at
 * checkpoints. Exits non-zero on invalid JSON or parity failure.
 *
 * Bun-only by design: it uses Bun globals (`Bun.file`, `Bun.Glob`) instead of
 * `node:*` imports because everything under `apps/mobile/` is a client
 * surface for the server-only boundary checker.
 */
declare const Bun: {
  file(path: string): { text(): Promise<string> };
  write(path: string, content: string): Promise<number>;
  Glob: new (pattern: string) => {
    scan(options: { cwd: string; onlyFiles: boolean }): AsyncIterable<string>;
  };
};

const locales = ["en", "fr", "ar"] as const;
type Locale = (typeof locales)[number];
type MessageCatalog = Record<string, unknown>;

// `import.meta.dir` is this script's directory (`<mobile>/scripts`).
const mobileRoot = import.meta.dir.replace(/[\\/][^\\/]*$/, "");
const writeMode = process.argv.includes("--write");

function isCatalog(value: unknown): value is MessageCatalog {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepMergeMessages(base: MessageCatalog, fragment: MessageCatalog): MessageCatalog {
  const merged: MessageCatalog = { ...base };
  for (const [key, value] of Object.entries(fragment)) {
    const existing = merged[key];
    merged[key] =
      isCatalog(existing) && isCatalog(value) ? deepMergeMessages(existing, value) : value;
  }
  return merged;
}

function flattenKeys(catalog: MessageCatalog, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(catalog)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isCatalog(value)) keys.push(...flattenKeys(value, path));
    else keys.push(path);
  }
  return keys.sort();
}

async function loadJson(relativePath: string): Promise<MessageCatalog> {
  const parsed = JSON.parse(await Bun.file(`${mobileRoot}/${relativePath}`).text()) as unknown;
  if (!isCatalog(parsed)) throw new Error(`Catalog at ${relativePath} is not a JSON object.`);
  return parsed;
}

interface FeatureFragment {
  feature: string;
  catalog: MessageCatalog;
}

/** Discover `src/features/<feature>/messages/<locale>.json`; absence is fine. */
async function loadFeatureFragments(locale: Locale): Promise<FeatureFragment[]> {
  const fragments: FeatureFragment[] = [];
  const glob = new Bun.Glob(`src/features/*/messages/${locale}.json`);
  for await (const scannedPath of glob.scan({ cwd: mobileRoot, onlyFiles: true })) {
    const relativePath = scannedPath.replaceAll("\\", "/");
    const feature = relativePath.split("/")[2] ?? "";
    fragments.push({ feature, catalog: await loadJson(relativePath) });
  }
  return fragments.sort((a, b) => a.feature.localeCompare(b.feature));
}

let failed = false;
const mergedByLocale = new Map<Locale, MessageCatalog>();
const fragmentKeysByFeature = new Map<string, Map<Locale, string[]>>();

for (const locale of locales) {
  let merged = await loadJson(`src/i18n/messages/${locale}.json`);
  const fragments = await loadFeatureFragments(locale);
  for (const fragment of fragments) {
    merged = deepMergeMessages(merged, fragment.catalog);
    const perLocale = fragmentKeysByFeature.get(fragment.feature) ?? new Map();
    perLocale.set(locale, flattenKeys(fragment.catalog));
    fragmentKeysByFeature.set(fragment.feature, perLocale);
  }
  mergedByLocale.set(locale, merged);
  console.log(
    `${locale}: base + ${fragments.length} fragment(s) [${fragments
      .map((f) => f.feature)
      .join(", ")}] -> ${flattenKeys(merged).length} keys`,
  );

  if (writeMode) {
    const basePath = `${mobileRoot}/src/i18n/messages/${locale}.json`;
    await Bun.write(basePath, `${JSON.stringify(merged, null, 2)}\n`);
    console.log(`${locale}: folded fragments into ${basePath}`);
  }
}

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
  console.error("merge-messages (mobile): FAILED");
  process.exit(1);
}
console.log("merge-messages (mobile): OK");
