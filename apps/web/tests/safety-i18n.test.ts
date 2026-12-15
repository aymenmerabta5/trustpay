import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import en from "../src/features/settings/i18n/en.json";
import fr from "../src/features/settings/i18n/fr.json";
import ar from "../src/features/settings/i18n/ar.json";
import checkoutEn from "../src/features/checkout/i18n/en.json";
import checkoutFr from "../src/features/checkout/i18n/fr.json";
import checkoutAr from "../src/features/checkout/i18n/ar.json";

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

const ROOT = join(import.meta.dir, "..");

describe("safety i18n fragments", () => {
  test("settings safety copy exists in EN/FR/AR with identical keys", () => {
    const keys = expectSameKeys([en, fr, ar], "settings");
    expect([...keys].every((key) => key.startsWith("settingsSafety."))).toBe(true);
    expect(keys.size).toBeGreaterThan(40);
  });

  test("checkout copy stays in parity across EN/FR/AR after the safety additions", () => {
    const keys = expectSameKeys([checkoutEn, checkoutFr, checkoutAr], "checkout");
    for (const key of [
      "checkout.qr.trustMerchant",
      "checkout.qr.trustedMerchant",
      "checkout.errors.dailyLimitExceeded",
    ]) {
      expect(keys.has(key)).toBe(true);
    }
  });

  test("every literal translation key in the safety views exists in the catalog", () => {
    const componentsDir = join(ROOT, "src/features/settings/components");
    const source = readdirSync(componentsDir)
      .filter((file) => file.startsWith("safety-") && file.endsWith(".tsx"))
      .map((file) => readFileSync(join(componentsDir, file), "utf8"))
      .join("\n");
    const used = new Set(
      [...source.matchAll(/\bt\("([^"]+)"/g)].map((match) => match[1] as string),
    );
    expect(used.size).toBeGreaterThan(10);
    const catalog = keysOf(en);
    const missing = [...used].filter((key) => !catalog.has(`settingsSafety.${key}`));
    expect(missing).toEqual([]);
  });
});
