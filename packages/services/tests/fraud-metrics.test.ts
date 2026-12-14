import { describe, expect, it } from "bun:test";
import { summarizeDispositions, type DispositionRow } from "../src/risk/fraud/metrics";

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
    expect(summary.confirmationRate).toBeCloseTo(0.8, 12);
  });

  it("ignores escalated when computing precision", () => {
    const withEscalated = summarizeDispositions([
      row("confirmed_fraud", "analyst", 1),
      row("legitimate", "analyst", 1),
      row("escalated", "analyst", 100),
    ]);
    expect(withEscalated.precisionAtReview).toBeCloseTo(0.5, 12);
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
  });

  it("returns null rates when only escalations were reviewed", () => {
    const summary = summarizeDispositions([row("escalated", "analyst", 2)]);
    expect(summary.human.escalated).toBe(2);
    expect(summary.precisionAtReview).toBeNull();
    expect(summary.confirmationRate).toBeNull();
  });

  it("ignores empty or malformed rows", () => {
    const summary = summarizeDispositions([
      { disposition: null, source: "analyst", total: 3 },
      { disposition: "legitimate", source: null, total: 3 },
      { disposition: "legitimate", source: "analyst", total: 0 },
    ]);
    expect(summary.human).toEqual({ confirmedFraud: 0, legitimate: 0, escalated: 0 });
    expect(summary.precisionAtReview).toBeNull();
  });
});
