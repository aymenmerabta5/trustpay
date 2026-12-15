import { describe, expect, it } from "bun:test";
import {
  SUSPICION_FACTOR_MESSAGE_KEYS,
  clampSuspicionScore,
  spendToIncomeRatio,
} from "../src/features/admin-users/models";
import { ADMIN_USER_SUSPICION_FACTORS } from "../src/features/admin-users/types";

describe("admin suspicion presentation model", () => {
  it("clamps and rounds the server score into the meter range", () => {
    expect(clampSuspicionScore(-12)).toBe(0);
    expect(clampSuspicionScore(0)).toBe(0);
    expect(clampSuspicionScore(42.6)).toBe(43);
    expect(clampSuspicionScore(100)).toBe(100);
    expect(clampSuspicionScore(140)).toBe(100);
    expect(clampSuspicionScore(Number.NaN)).toBe(0);
    expect(clampSuspicionScore(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it("translates every server factor code", () => {
    expect(Object.keys(SUSPICION_FACTOR_MESSAGE_KEYS).sort()).toEqual(
      [...ADMIN_USER_SUSPICION_FACTORS].sort(),
    );
    for (const key of Object.values(SUSPICION_FACTOR_MESSAGE_KEYS)) {
      expect(key.startsWith("about.factor")).toBe(true);
    }
  });

  it("only reports a spending ratio when income is declared", () => {
    expect(spendToIncomeRatio(0, 10_000)).toBeNull();
    expect(spendToIncomeRatio(10_000, 5_000)).toBe(0.5);
  });
});
