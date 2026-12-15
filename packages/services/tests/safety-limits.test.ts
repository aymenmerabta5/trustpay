import { describe, expect, it } from "bun:test";
import {
  DAILY_LIMIT_BY_KYC_TIER,
  DAILY_LIMIT_OVERRIDE_ENV,
  dailyLimitForKycTier,
  evaluateDailyLimit,
  normalizeFraudReasonCodes,
  normalizeReceiptReference,
  parseDailyLimitOverride,
  startOfLocalDay,
} from "../src/safety/pure";

describe("daily transaction limits", () => {
  it("allows a payment that exactly uses the remaining allowance", () => {
    const evaluation = evaluateDailyLimit({
      limitMinor: DAILY_LIMIT_BY_KYC_TIER.none,
      spentMinor: 1_000_000,
      amountMinor: DAILY_LIMIT_BY_KYC_TIER.none - 1_000_000,
    });
    expect(evaluation.allowed).toBe(true);
    expect(evaluation.remainingMinor).toBe(DAILY_LIMIT_BY_KYC_TIER.none - 1_000_000);
    expect(evaluation.exceededByMinor).toBe(0);
  });

  it("rejects one centime above the remaining allowance", () => {
    const evaluation = evaluateDailyLimit({
      limitMinor: 1_000,
      spentMinor: 900,
      amountMinor: 101,
    });
    expect(evaluation.allowed).toBe(false);
    expect(evaluation.remainingMinor).toBe(100);
    expect(evaluation.exceededByMinor).toBe(1);
  });

  it("treats an exhausted day as blocking any positive amount", () => {
    expect(evaluateDailyLimit({ limitMinor: 500, spentMinor: 700, amountMinor: 1 }).allowed).toBe(
      false,
    );
    const evaluation = evaluateDailyLimit({ limitMinor: 500, spentMinor: 700, amountMinor: 1 });
    expect(evaluation.remainingMinor).toBe(0);
  });

  it("never allows an invalid amount", () => {
    for (const amountMinor of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
      expect(evaluateDailyLimit({ limitMinor: 1_000, spentMinor: 0, amountMinor }).allowed).toBe(
        false,
      );
    }
  });

  it("uses the unverified tier for unknown KYC levels", () => {
    expect(dailyLimitForKycTier("basic")).toBe(DAILY_LIMIT_BY_KYC_TIER.basic);
    expect(dailyLimitForKycTier("none")).toBe(DAILY_LIMIT_BY_KYC_TIER.none);
    expect(dailyLimitForKycTier("mystery")).toBe(DAILY_LIMIT_BY_KYC_TIER.none);
    expect(dailyLimitForKycTier(null)).toBe(DAILY_LIMIT_BY_KYC_TIER.none);
  });

  it("only accepts a positive integer server override", () => {
    expect(parseDailyLimitOverride("2500000")).toBe(2_500_000);
    expect(parseDailyLimitOverride(" 42 ")).toBe(42);
    for (const raw of ["", "0", "-5", "1.5", "abc", "1e9", null, undefined]) {
      expect(parseDailyLimitOverride(raw)).toBeNull();
    }
    expect(DAILY_LIMIT_OVERRIDE_ENV).toBe("TRUSTPAY_DAILY_TXN_LIMIT_MINOR");
  });

  it("starts the window at local midnight for the Algerian offset", () => {
    const now = new Date("2026-03-10T00:30:00+01:00");
    expect(startOfLocalDay(now).toISOString()).toBe("2026-03-09T23:00:00.000Z");
    const utc = startOfLocalDay(new Date("2026-03-10T12:00:00Z"), 0);
    expect(utc.toISOString()).toBe("2026-03-10T00:00:00.000Z");
  });
});

describe("fraud report normalisation", () => {
  it("uppercases, de-duplicates and filters reason codes", () => {
    expect(
      normalizeFraudReasonCodes([
        " rc_new_device ",
        "RC_NEW_DEVICE",
        "free text with spaces",
        "bad<script>",
        "RC_VELOCITY_1H",
      ]),
    ).toEqual(["RC_NEW_DEVICE", "RC_VELOCITY_1H"]);
  });

  it("caps the number of codes and tolerates undefined", () => {
    const many = Array.from({ length: 20 }, (_, index) => `RC_${index}`);
    expect(normalizeFraudReasonCodes(many)).toHaveLength(12);
    expect(normalizeFraudReasonCodes(undefined)).toEqual([]);
  });
});

describe("receipt references", () => {
  it("normalises an invoice reference", () => {
    expect(normalizeReceiptReference(" inv-2026 0001 ")).toBe("INV-20260001");
  });

  it("rejects references that are too short or carry unsafe characters", () => {
    for (const raw of ["", "ab", "inv 2026<script>", null, undefined, "x".repeat(80)]) {
      expect(normalizeReceiptReference(raw)).toBeNull();
    }
  });
});
