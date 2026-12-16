import { describe, expect, test } from "bun:test";
import {
  formatConfidence,
  formatShowcaseMoney,
  isKnownScenario,
  layerLabelKey,
  shortHash,
  shortId,
  verdictKey,
} from "../src/features/attack-lab/tier-model";

describe("attack-lab tier showcase model", () => {
  test("verdictKey maps known verdicts and falls back to unknown", () => {
    expect(verdictKey("stopped")).toBe("stopped");
    expect(verdictKey("succeeded")).toBe("succeeded");
    expect(verdictKey("baseline_passed")).toBe("baseline_passed");
    expect(verdictKey("weird")).toBe("unknown");
  });

  test("shortId strips the lab case prefix and truncates long ids", () => {
    expect(shortId("case:lab:12345678-aaaa-bbbb-cccc-1234567890ab")).toBe("12345678…");
    expect(shortId("case:lab:abc")).toBe("abc");
    expect(shortId("run-1")).toBe("run-1");
  });

  test("shortHash truncates long hashes for display", () => {
    expect(shortHash("abcdef0123456789abcdef")).toBe("abcdef012345…");
    expect(shortHash("short")).toBe("short");
  });

  test("formatConfidence renders whole percentages", () => {
    expect(formatConfidence(0.89, "en-US")).toBe("89%");
    expect(formatConfidence(0.97, "en-US")).toBe("97%");
    expect(formatConfidence(0.55, "en-US")).toBe("55%");
  });

  test("formatShowcaseMoney formats minor units with the currency", () => {
    const formatted = formatShowcaseMoney(200_000, "DZD", "en-US");
    expect(formatted).toContain("2,000");
    expect(formatted).toMatch(/DZD|DA/);
  });

  test("layerLabelKey and isKnownScenario only resolve known ids", () => {
    expect(layerLabelKey("risk_recipient")).toBe("layers.risk_recipient");
    expect(layerLabelKey("unknown_layer")).toBeNull();
    expect(isKnownScenario("account_takeover")).toBe(true);
    expect(isKnownScenario("qr_adversarial")).toBe(true);
    expect(isKnownScenario("unknown")).toBe(false);
  });
});
