import { describe, expect, it } from "bun:test";
import {
  assessSuspicion,
  classifyFraudRisk,
  HIGH_SUSPICION_MIN_SCORE,
  LOW_SUSPICION_MIN_SCORE,
  MAX_SUSPICION_SCORE,
} from "../src/admin/policy";

const dzd = (amount: number) => amount * 100;

describe("fraud risk from monthly income and spending", () => {
  it("stays normal while spending does not exceed income", () => {
    expect(classifyFraudRisk({ incomeMinor: dzd(100_000), monthlySpendMinor: 0 })).toBe("normal");
    expect(classifyFraudRisk({ incomeMinor: dzd(100_000), monthlySpendMinor: dzd(60_000) })).toBe(
      "normal",
    );
    expect(classifyFraudRisk({ incomeMinor: dzd(100_000), monthlySpendMinor: dzd(100_000) })).toBe(
      "normal",
    );
  });

  it("flags low suspicion when spending exceeds income by up to 50%", () => {
    expect(classifyFraudRisk({ incomeMinor: dzd(100_000), monthlySpendMinor: dzd(100_001) })).toBe(
      "low_suspicion",
    );
    expect(classifyFraudRisk({ incomeMinor: dzd(100_000), monthlySpendMinor: dzd(150_000) })).toBe(
      "low_suspicion",
    );
  });

  it("flags high suspicion when spending exceeds 1.5x income", () => {
    expect(classifyFraudRisk({ incomeMinor: dzd(100_000), monthlySpendMinor: dzd(150_001) })).toBe(
      "high_suspicion",
    );
    expect(classifyFraudRisk({ incomeMinor: dzd(100_000), monthlySpendMinor: dzd(400_000) })).toBe(
      "high_suspicion",
    );
  });

  it("treats spending without declared income as high suspicion", () => {
    expect(classifyFraudRisk({ incomeMinor: 0, monthlySpendMinor: 0 })).toBe("normal");
    expect(classifyFraudRisk({ incomeMinor: 0, monthlySpendMinor: dzd(1) })).toBe("high_suspicion");
  });
});

const now = new Date("2026-12-15T12:00:00.000Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

function signals(overrides: Partial<Parameters<typeof assessSuspicion>[0]> = {}) {
  return {
    incomeMinor: dzd(100_000),
    monthlySpendMinor: dzd(50_000),
    banned: false,
    emailVerified: true,
    accountCreatedAt: daysAgo(90),
    ...overrides,
  };
}

describe("suspicion index", () => {
  it("keeps a verified, established, active account at zero", () => {
    expect(assessSuspicion(signals(), now)).toEqual({ score: 0, level: "normal", factors: [] });
  });

  it("scores spending above income and above 1.5x income", () => {
    const low = assessSuspicion(signals({ monthlySpendMinor: dzd(120_000) }), now);
    expect(low.score).toBe(30);
    expect(low.level).toBe("low_suspicion");
    expect(low.factors).toEqual([{ code: "spend_income_ratio", points: 30 }]);

    const high = assessSuspicion(signals({ monthlySpendMinor: dzd(160_000) }), now);
    expect(high.score).toBe(60);
    expect(high.level).toBe("high_suspicion");
    expect(high.factors).toEqual([{ code: "spend_income_ratio", points: 60 }]);
  });

  it("scores spending declared without income", () => {
    const result = assessSuspicion(signals({ incomeMinor: 0, monthlySpendMinor: dzd(1) }), now);
    expect(result.score).toBe(65);
    expect(result.level).toBe("high_suspicion");
    expect(result.factors).toEqual([{ code: "spend_without_income", points: 65 }]);
  });

  it("adds suspension, unverified email, and new-account signals", () => {
    const result = assessSuspicion(
      signals({
        monthlySpendMinor: dzd(120_000),
        banned: true,
        emailVerified: false,
        accountCreatedAt: daysAgo(2),
      }),
      now,
    );
    expect(result.score).toBe(70);
    expect(result.level).toBe("high_suspicion");
    expect(result.factors.map((factor) => factor.code)).toEqual([
      "spend_income_ratio",
      "account_suspended",
      "email_unverified",
      "new_account",
    ]);
  });

  it("clamps the score at the maximum", () => {
    const result = assessSuspicion(
      signals({
        incomeMinor: 0,
        monthlySpendMinor: dzd(10_000),
        banned: true,
        emailVerified: false,
        accountCreatedAt: daysAgo(0),
      }),
      now,
    );
    expect(result.score).toBe(MAX_SUSPICION_SCORE);
  });

  it("skips the age signal when the creation date is unknown or old", () => {
    expect(
      assessSuspicion(signals({ accountCreatedAt: null, emailVerified: false }), now).factors,
    ).toEqual([{ code: "email_unverified", points: 10 }]);
    expect(assessSuspicion(signals({ accountCreatedAt: daysAgo(8) }), now).factors).toEqual([]);
  });

  it("uses the documented band boundaries", () => {
    // Unverified (10) + new account (10) = 20, below the low band.
    expect(
      assessSuspicion(signals({ emailVerified: false, accountCreatedAt: daysAgo(1) }), now).level,
    ).toBe("normal");
    // Suspended (20) + unverified (10) = 30, inside the low band.
    expect(assessSuspicion(signals({ banned: true, emailVerified: false }), now).level).toBe(
      "low_suspicion",
    );
    // Exactly the high threshold is high.
    expect(HIGH_SUSPICION_MIN_SCORE).toBe(60);
    expect(LOW_SUSPICION_MIN_SCORE).toBe(25);
  });
});
