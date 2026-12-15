import { describe, expect, it } from "bun:test";
import {
  assessmentRates,
  maturityCutoff,
  maturitySummary,
  mergeMoneyByCurrency,
  summarizeDispositions,
  type DispositionRow,
} from "../src/risk/fraud/metrics";

function row(disposition: string, source: string, total: number): DispositionRow {
  return { disposition, source, total };
}

describe("fraud metrics disposition summary", () => {
  it("separates human fraud, false alarms, escalations and simulated outcomes", () => {
    const summary = summarizeDispositions([
      row("confirmed_fraud", "analyst", 4),
      row("legitimate", "analyst", 1),
      row("escalated", "analyst", 3),
      row("confirmed_fraud", "simulated", 2),
      row("legitimate", "simulated", 2),
      row("escalated", "simulated", 1),
      row("confirmed_fraud", "imported_external", 9),
    ]);

    expect(summary.human).toEqual({ confirmedFraud: 4, legitimate: 1, escalated: 3 });
    expect(summary.simulated).toEqual({ confirmedFraud: 2, legitimate: 2, escalated: 1 });
    expect(summary.falseAlarms).toBe(1);
    // escalated is a third outcome, not a negative class: 4 / (4 + 1).
    expect(summary.precisionAtReview).toBeCloseTo(0.8, 12);
    // The confirmation rate counts escalations in the denominator: 4 / (4 + 1 + 3).
    expect(summary.confirmationRate).toBeCloseTo(0.5, 12);
    expect(summary.falsePositiveRate).toBeCloseTo(0.2, 12);
  });

  it("ignores escalated when computing precision", () => {
    const withEscalated = summarizeDispositions([
      row("confirmed_fraud", "analyst", 1),
      row("legitimate", "analyst", 1),
      row("escalated", "analyst", 100),
    ]);
    expect(withEscalated.precisionAtReview).toBeCloseTo(0.5, 12);
    // Same confirmed/legitimate pair, but escalations pull the rate down.
    expect(withEscalated.confirmationRate).toBeCloseTo(1 / 102, 12);
    expect(withEscalated.confirmationRate).not.toBe(withEscalated.precisionAtReview);
  });

  it("does not count simulated dispositions as human ground truth", () => {
    const summary = summarizeDispositions([
      row("confirmed_fraud", "simulated", 10),
      row("legitimate", "simulated", 10),
    ]);
    expect(summary.human).toEqual({ confirmedFraud: 0, legitimate: 0, escalated: 0 });
    expect(summary.simulated.confirmedFraud).toBe(10);
    expect(summary.falseAlarms).toBe(0);
    expect(summary.precisionAtReview).toBeNull();
    expect(summary.confirmationRate).toBeNull();
    expect(summary.falsePositiveRate).toBeNull();
  });

  it("returns null precision but a zero confirmation rate when only escalations were reviewed", () => {
    const summary = summarizeDispositions([row("escalated", "analyst", 2)]);
    expect(summary.human.escalated).toBe(2);
    expect(summary.precisionAtReview).toBeNull();
    // Escalations are reviewed, just not confirmed: 0 / (0 + 0 + 2).
    expect(summary.confirmationRate).toBe(0);
    expect(summary.falsePositiveRate).toBeNull();
  });

  it("ignores empty or malformed rows", () => {
    const summary = summarizeDispositions([
      { disposition: null, source: "analyst", total: 3 },
      { disposition: "legitimate", source: null, total: 3 },
      { disposition: "legitimate", source: "analyst", total: 0 },
    ]);
    expect(summary.human).toEqual({ confirmedFraud: 0, legitimate: 0, escalated: 0 });
    expect(summary.precisionAtReview).toBeNull();
    expect(summary.confirmationRate).toBeNull();
    expect(summary.falsePositiveRate).toBeNull();
  });
});

describe("assessmentRates", () => {
  it("derives decision shares and step-up friction from one window", () => {
    expect(
      assessmentRates({ total: 10, approve: 5, review: 3, block: 2, challenge: 1, hold: 1 }),
    ).toEqual({ approveRate: 0.5, reviewRate: 0.3, blockRate: 0.2, frictionRate: 0.2 });
  });

  it("returns null for every rate when the window is empty", () => {
    expect(
      assessmentRates({ total: 0, approve: 0, review: 0, block: 0, challenge: 0, hold: 0 }),
    ).toEqual({ approveRate: null, reviewRate: null, blockRate: null, frictionRate: null });
  });

  it("keeps friction separate from approve, review and block", () => {
    const rates = assessmentRates({
      total: 4,
      approve: 0,
      review: 0,
      block: 0,
      challenge: 3,
      hold: 1,
    });
    expect(rates.frictionRate).toBe(1);
    expect(rates.approveRate).toBe(0);
    expect(rates.blockRate).toBe(0);
  });
});

describe("label maturity", () => {
  const NOW = new Date("2026-01-10T00:00:00.000Z");

  it("puts the cutoff exactly maturityDays before now", () => {
    expect(maturityCutoff(NOW, 7).toISOString()).toBe("2026-01-03T00:00:00.000Z");
    expect(maturityCutoff(NOW, 0).getTime()).toBe(NOW.getTime());
  });

  it("summarizes mature and immature labels with their rate", () => {
    expect(maturitySummary({ mature: 6, immature: 2 }, 7)).toEqual({
      maturityDays: 7,
      mature: 6,
      immature: 2,
      maturityRate: 0.75,
    });
  });

  it("returns a null rate when no human labels were decided", () => {
    expect(maturitySummary({ mature: 0, immature: 0 }, 7).maturityRate).toBeNull();
  });
});

describe("mergeMoneyByCurrency", () => {
  it("merges both aggregates per currency and sorts by currency", () => {
    const merged = mergeMoneyByCurrency(
      [
        {
          currency: "DZD",
          assessedVolumeMinor: 100_000,
          blockedVolumeMinor: 40_000,
          expectedLossMinor: 12_500,
        },
        {
          currency: "EUR",
          assessedVolumeMinor: 9_900,
          blockedVolumeMinor: 0,
          expectedLossMinor: 0,
        },
      ],
      [
        { currency: "DZD", confirmedFraudMinor: 25_000, blockedLegitimateMinor: 15_000 },
        { currency: "USD", confirmedFraudMinor: 700, blockedLegitimateMinor: 0 },
      ],
    );

    expect(merged.map((entry) => entry.currency)).toEqual(["DZD", "EUR", "USD"]);
    expect(merged[0]).toEqual({
      currency: "DZD",
      assessedVolumeMinor: 100_000,
      blockedVolumeMinor: 40_000,
      blockedLegitimateMinor: 15_000,
      confirmedFraudMinor: 25_000,
      expectedLossMinor: 12_500,
    });
    // A currency seen by only one aggregate keeps zeros for the other.
    expect(merged[1]).toEqual({
      currency: "EUR",
      assessedVolumeMinor: 9_900,
      blockedVolumeMinor: 0,
      blockedLegitimateMinor: 0,
      confirmedFraudMinor: 0,
      expectedLossMinor: 0,
    });
  });

  it("never sums across currencies and skips rows without one", () => {
    const merged = mergeMoneyByCurrency(
      [
        {
          currency: null,
          assessedVolumeMinor: 1_000,
          blockedVolumeMinor: 1_000,
          expectedLossMinor: 1_000,
        },
      ],
      [{ currency: "DZD", confirmedFraudMinor: 100, blockedLegitimateMinor: 50 }],
    );

    expect(merged).toHaveLength(1);
    expect(merged[0]?.assessedVolumeMinor).toBe(0);
    expect(merged[0]?.confirmedFraudMinor).toBe(100);
    expect(merged[0]?.blockedLegitimateMinor).toBe(50);
  });

  it("keeps amounts as exact integer minor units", () => {
    const merged = mergeMoneyByCurrency(
      [
        {
          currency: "DZD",
          assessedVolumeMinor: 9_007_199_254_740_991,
          blockedVolumeMinor: 0,
          expectedLossMinor: 0,
        },
      ],
      [],
    );
    expect(merged[0]?.assessedVolumeMinor).toBe(9_007_199_254_740_991);
  });
});
