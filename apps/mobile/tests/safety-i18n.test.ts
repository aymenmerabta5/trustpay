import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import en from "../src/features/settings/messages/en.json";
import fr from "../src/features/settings/messages/fr.json";
import ar from "../src/features/settings/messages/ar.json";
import checkoutEn from "../src/features/checkout/messages/en.json";
import checkoutFr from "../src/features/checkout/messages/fr.json";
import checkoutAr from "../src/features/checkout/messages/ar.json";

const ROOT = join(import.meta.dir, "..");

function flatten(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, nested]) =>
    flatten(nested, prefix ? `${prefix}.${key}` : key),
  );
}

function keysOf(catalog: unknown): Set<string> {
  return new Set(flatten(catalog));
}

function expectSameKeys(catalogs: readonly unknown[], label: string): Set<string> {
  const [reference, ...rest] = catalogs.map(keysOf);
  for (const other of rest) {
    const missing = [...reference!].filter((key) => !other.has(key));
    const extra = [...other].filter((key) => !reference!.has(key));
    expect({ label, missing, extra }).toEqual({ label, missing: [], extra: [] });
  }
  return reference!;
}

describe("mobile safety i18n", () => {
  test("settings safety copy exists in EN/FR/AR with identical keys", () => {
    const keys = expectSameKeys([en, fr, ar], "settings");
    expect([...keys].every((key) => key.startsWith("settingsSafety."))).toBe(true);
    expect(keys.size).toBeGreaterThan(30);
  });

  test("checkout copy stays in parity after the daily-limit addition", () => {
    const keys = expectSameKeys([checkoutEn, checkoutFr, checkoutAr], "checkout");
    expect(keys.has("checkout.errors.dailyLimitExceeded")).toBe(true);
  });

  test("every literal key used by the safety screens exists in the catalog", () => {
    const settingsDir = join(ROOT, "src/features/settings");
    const componentsDir = join(settingsDir, "components");
    const source = [
      join(settingsDir, "safety-section.tsx"),
      ...readdirSync(componentsDir)
        .filter((file) => file.startsWith("safety-") && file.endsWith(".tsx"))
        .map((file) => join(componentsDir, file)),
    ]
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    const used = new Set(
      [...source.matchAll(/\bt\("([^"]+)"/g)].map((match) => match[1] as string),
    );
    expect(used.size).toBeGreaterThan(10);
    const catalog = keysOf(en);
    expect([...used].filter((key) => !catalog.has(`settingsSafety.${key}`))).toEqual([]);
  });
});
