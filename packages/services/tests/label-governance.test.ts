import { describe, expect, it } from "bun:test";
import {
  DEFAULT_MAX_MODEL_AGE_DAYS,
  DEFAULT_MIN_CONFIRMATIONS,
  isEligibleForTraining,
  labelQualitySummary,
  labelToTarget,
  maturityWindowEnd,
  retrainingTrigger,
  type LabelDisposition,
  type LabelRecord,
  type LabelSource,
} from "../src/risk/labels/label-governance";

const DAY = 86_400_000;
const NOW = new Date("2026-09-01T12:00:00.000Z");
const DECIDED = new Date(NOW.getTime() - 10 * DAY);

const ALL_DISPOSITIONS: readonly LabelDisposition[] = [
  "confirmed_fraud",
  "legitimate",
  "escalated",
  "pending",
  "reopened",
  "expired",
];

const CENSORED: readonly LabelDisposition[] = ["escalated", "pending", "reopened", "expired"];

function label(overrides: Partial<LabelRecord> = {}): LabelRecord {
  return {
    id: "label-1",
    queueId: "queue-1",
    disposition: "confirmed_fraud",
    source: "analyst",
    decidedAt: DECIDED,
    ...overrides,
  };
}

describe("labelToTarget", () => {
  it("maps every disposition exhaustively", () => {
    const expected: Record<LabelDisposition, 1 | 0 | null> = {
      confirmed_fraud: 1,
      legitimate: 0,
      escalated: null,
      pending: null,
      reopened: null,
      expired: null,
    };
    for (const disposition of ALL_DISPOSITIONS) {
      expect(labelToTarget(disposition)).toBe(expected[disposition]);
    }
  });

  it("censors non-final dispositions instead of treating them as negatives", () => {
    for (const disposition of CENSORED) {
      expect(labelToTarget(disposition)).toBeNull();
      expect(labelToTarget(disposition)).not.toBe(0);
    }
  });
});

describe("maturityWindowEnd", () => {
  it("adds the maturity days to decidedAt", () => {
    const decided = new Date("2026-08-01T00:00:00.000Z");
    expect(maturityWindowEnd("confirmed_fraud", decided, 7)?.toISOString()).toBe(
      "2026-08-08T00:00:00.000Z",
    );
    expect(maturityWindowEnd("legitimate", decided.toISOString(), 0.5)?.toISOString()).toBe(
      "2026-08-01T12:00:00.000Z",
    );
  });

  it("reads zone-less ISO timestamps as UTC instead of host-local time", () => {
    // `new Date("2026-08-01T00:00:00")` would apply the host offset; the shared
    // parseInstant treats a naive value as UTC.
    expect(maturityWindowEnd("confirmed_fraud", "2026-08-01T00:00:00", 7)?.toISOString()).toBe(
      "2026-08-08T00:00:00.000Z",
    );
    // Mixing a naive decidedAt with an explicit-UTC now exposes the shift.
    expect(
      isEligibleForTraining(label({ decidedAt: "2026-08-01T00:00:00" }), {
        now: "2026-08-07T23:00:00Z",
        maturityDays: 7,
      }),
    ).toEqual({ eligible: false, reason: "not_mature" });
  });

  it("returns null without a decision or for a censored disposition", () => {
    expect(maturityWindowEnd("confirmed_fraud", null, 7)).toBeNull();
    for (const disposition of CENSORED) {
      expect(maturityWindowEnd(disposition, DECIDED, 7)).toBeNull();
    }
  });

  it("rejects invalid dates and invalid maturity windows", () => {
    expect(() => maturityWindowEnd("confirmed_fraud", "not-a-date", 7)).toThrow(RangeError);
    expect(() => maturityWindowEnd("confirmed_fraud", new Date(Number.NaN), 7)).toThrow(RangeError);
    expect(() => maturityWindowEnd("confirmed_fraud", DECIDED, -1)).toThrow(RangeError);
    expect(() => maturityWindowEnd("confirmed_fraud", DECIDED, Number.NaN)).toThrow(RangeError);
    expect(() => maturityWindowEnd("confirmed_fraud", DECIDED, 1e20)).toThrow(RangeError);
  });
});

describe("isEligibleForTraining", () => {
  const decided = new Date("2026-08-01T00:00:00.000Z");
  const maturity = new Date(decided.getTime() + 7 * DAY);

  it("is eligible exactly at the maturity boundary", () => {
    expect(
      isEligibleForTraining(label({ decidedAt: decided }), {
        now: maturity,
        maturityDays: 7,
      }),
    ).toEqual({ eligible: true, reason: "eligible" });
  });

  it("is not eligible one millisecond before maturity", () => {
    expect(
      isEligibleForTraining(label({ decidedAt: decided }), {
        now: new Date(maturity.getTime() - 1),
        maturityDays: 7,
      }),
    ).toEqual({ eligible: false, reason: "not_mature" });
  });

  it("requires a decidedAt", () => {
    expect(
      isEligibleForTraining(label({ decidedAt: null }), { now: NOW, maturityDays: 7 }),
    ).toEqual({ eligible: false, reason: "missing_decided_at" });
  });

  it("never trains on a censored disposition, even when mature", () => {
    for (const disposition of CENSORED) {
      expect(
        isEligibleForTraining(label({ disposition, decidedAt: DECIDED }), {
          now: NOW,
          maturityDays: 0,
        }),
      ).toEqual({ eligible: false, reason: "censored" });
    }
  });

  it("excludes simulated labels", () => {
    expect(
      isEligibleForTraining(label({ source: "simulated" }), { now: NOW, maturityDays: 7 }),
    ).toEqual({ eligible: false, reason: "source_not_allowed" });
  });

  it("rejects unknown sources at runtime instead of treating them as eligible", () => {
    // A cast or an untyped row can carry a value outside the LabelSource union.
    const unknown = label({ source: "bogus" as LabelSource });
    expect(isEligibleForTraining(unknown, { now: NOW, maturityDays: 7 })).toEqual({
      eligible: false,
      reason: "source_not_allowed",
    });
    expect(
      isEligibleForTraining(unknown, { now: NOW, maturityDays: 7, requireAnalystSource: true }),
    ).toEqual({ eligible: false, reason: "source_not_allowed" });
  });

  it("accepts imported labels unless analyst source is required", () => {
    expect(
      isEligibleForTraining(label({ source: "imported_external" }), {
        now: NOW,
        maturityDays: 7,
      }),
    ).toEqual({ eligible: true, reason: "eligible" });
    expect(
      isEligibleForTraining(label({ source: "imported_external" }), {
        now: NOW,
        maturityDays: 7,
        requireAnalystSource: true,
      }),
    ).toEqual({ eligible: false, reason: "source_not_allowed" });
    expect(
      isEligibleForTraining(label({ source: "simulated" }), {
        now: NOW,
        maturityDays: 7,
        requireAnalystSource: true,
      }),
    ).toEqual({ eligible: false, reason: "source_not_allowed" });
    expect(
      isEligibleForTraining(label({ source: "analyst" }), {
        now: NOW,
        maturityDays: 7,
        requireAnalystSource: true,
      }),
    ).toEqual({ eligible: true, reason: "eligible" });
  });

  it("rejects invalid dates and maturity days", () => {
    expect(() => isEligibleForTraining(label(), { now: "nope", maturityDays: 7 })).toThrow(
      RangeError,
    );
    expect(() =>
      isEligibleForTraining(label({ decidedAt: "nope" }), { now: NOW, maturityDays: 7 }),
    ).toThrow(RangeError);
    expect(() =>
      isEligibleForTraining(label(), { now: NOW, maturityDays: Number.POSITIVE_INFINITY }),
    ).toThrow(RangeError);
  });
});

describe("retrainingTrigger", () => {
  it("does not fire without a signal", () => {
    expect(
      retrainingTrigger({
        driftAlert: false,
        newConfirmations: 0,
        lastTrainedAt: NOW,
        now: NOW,
      }),
    ).toEqual({ shouldRetrain: false, reasons: [] });
  });

  it("fires on drift", () => {
    expect(
      retrainingTrigger({
        driftAlert: true,
        newConfirmations: 0,
        lastTrainedAt: NOW,
        now: NOW,
      }),
    ).toEqual({ shouldRetrain: true, reasons: ["drift_alert"] });
  });

  it("fires at the confirmation threshold and not below it", () => {
    const base = { driftAlert: false, lastTrainedAt: NOW, now: NOW };
    expect(retrainingTrigger({ ...base, newConfirmations: 24 }).reasons).toEqual([]);
    expect(retrainingTrigger({ ...base, newConfirmations: 25 }).reasons).toEqual([
      "confirmation_threshold",
    ]);
    expect(
      retrainingTrigger({ ...base, newConfirmations: 5, minConfirmations: 5 }).reasons,
    ).toEqual(["confirmation_threshold"]);
  });

  it("fires only when the model is strictly older than maxAgeDays", () => {
    const base = { driftAlert: false, newConfirmations: 0, now: NOW };
    expect(
      retrainingTrigger({
        ...base,
        lastTrainedAt: new Date(NOW.getTime() - 30 * DAY),
      }).reasons,
    ).toEqual([]);
    expect(
      retrainingTrigger({
        ...base,
        lastTrainedAt: new Date(NOW.getTime() - 30 * DAY - 1),
      }).reasons,
    ).toEqual(["model_age"]);
    expect(
      retrainingTrigger({
        ...base,
        lastTrainedAt: new Date(NOW.getTime() - 2 * DAY),
        maxAgeDays: 1,
      }).reasons,
    ).toEqual(["model_age"]);
  });

  it("fires when the model was never trained", () => {
    expect(
      retrainingTrigger({
        driftAlert: false,
        newConfirmations: 0,
        lastTrainedAt: null,
        now: NOW,
      }),
    ).toEqual({ shouldRetrain: true, reasons: ["never_trained"] });
  });

  it("reports every trigger together", () => {
    expect(
      retrainingTrigger({
        driftAlert: true,
        newConfirmations: 30,
        lastTrainedAt: new Date(NOW.getTime() - 45 * DAY),
        now: NOW,
      }).reasons,
    ).toEqual(["drift_alert", "confirmation_threshold", "model_age"]);
  });

  it("documents the defaults", () => {
    expect(DEFAULT_MIN_CONFIRMATIONS).toBe(25);
    expect(DEFAULT_MAX_MODEL_AGE_DAYS).toBe(30);
  });

  it("rejects invalid dates and counts", () => {
    const valid = { driftAlert: false, newConfirmations: 0, lastTrainedAt: NOW, now: NOW };
    expect(() => retrainingTrigger({ ...valid, now: "nope" })).toThrow(RangeError);
    expect(() => retrainingTrigger({ ...valid, lastTrainedAt: "not-a-date" })).toThrow(RangeError);
    expect(() => retrainingTrigger({ ...valid, newConfirmations: -1 })).toThrow(RangeError);
    expect(() => retrainingTrigger({ ...valid, newConfirmations: 1.5 })).toThrow(RangeError);
    expect(() => retrainingTrigger({ ...valid, minConfirmations: -1 })).toThrow(RangeError);
    expect(() => retrainingTrigger({ ...valid, maxAgeDays: Number.NaN })).toThrow(RangeError);
  });
});

describe("labelQualitySummary", () => {
  it("returns zeros for no labels", () => {
    expect(labelQualitySummary([])).toEqual({
      confirmedFraud: 0,
      legitimate: 0,
      escalated: 0,
      censored: 0,
      simulatedExcluded: 0,
      eligible: 0,
    });
  });

  it("splits outcomes, censored labels and simulated exclusions", () => {
    const labels = [
      label({ id: "1", disposition: "confirmed_fraud", source: "analyst" }),
      label({ id: "2", disposition: "legitimate", source: "imported_external" }),
      label({ id: "3", disposition: "escalated", source: "analyst" }),
      label({ id: "4", disposition: "pending", source: "analyst", decidedAt: null }),
      label({ id: "5", disposition: "expired", source: "imported_external" }),
      label({ id: "6", disposition: "confirmed_fraud", source: "simulated" }),
      label({ id: "7", disposition: "legitimate", source: "simulated" }),
    ];
    expect(labelQualitySummary(labels)).toEqual({
      confirmedFraud: 1,
      legitimate: 1,
      escalated: 1,
      censored: 3,
      simulatedExcluded: 2,
      eligible: 2,
    });
  });

  it("never counts a censored disposition as legitimate", () => {
    const summary = labelQualitySummary(CENSORED.map((disposition) => label({ disposition })));
    expect(summary.legitimate).toBe(0);
    expect(summary.confirmedFraud).toBe(0);
    expect(summary.censored).toBe(CENSORED.length);
  });
});
