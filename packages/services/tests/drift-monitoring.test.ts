import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  DEFAULT_DRIFT_THRESHOLDS,
  averagePrecision,
  calibrationDrift,
  evaluateFeatureDrift,
  ksStatistic,
  psi,
  reviewRateDrift,
  scoreDistributionDrift,
  shouldPromoteChallenger,
  worstDriftStatus,
  type DriftThresholds,
} from "../src/risk/monitoring/drift";
import {
  challengerKindOf,
  challengerPolicyDecision,
  decisionForThresholds,
  deterministicUuid,
  normalizeServingThresholds,
  severityScore,
} from "../src/risk/monitoring/serving-policy";
import {
  hashDecisionAuditEntry,
  hashDecisionInput,
  verifyDecisionInputChain,
  type DecisionInputEntry,
  type DecisionInputRecord,
} from "../src/risk/monitoring/decision-chain";

const uniform = (length: number, offset = 0): number[] =>
  Array.from({ length }, (_, index) => offset + index / length);

const baseline = uniform(500);
const shifted = baseline.map((value) => value + 0.5);

describe("psi", () => {
  it("is ~0 for identical distributions", () => {
    expect(psi(baseline, baseline)).toBeCloseTo(0, 12);
  });

  it("is order independent", () => {
    const reversed = [...baseline].reverse();
    expect(psi(reversed, shifted)).toBe(psi(baseline, shifted));
  });

  it("flags a known shifted distribution above the alert threshold", () => {
    expect(psi(baseline, shifted)).toBeGreaterThan(DEFAULT_DRIFT_THRESHOLDS.alert);
  });

  it("returns NaN for empty samples and stays finite for tiny samples", () => {
    expect(Number.isNaN(psi([], [1, 2]))).toBe(true);
    expect(Number.isNaN(psi([1, 2], []))).toBe(true);
    expect(Number.isNaN(psi([], []))).toBe(true);
    expect(Number.isFinite(psi([1], [2]))).toBe(true);
    expect(Number.isFinite(psi([1, 2, 3], [4]))).toBe(true);
  });

  it("honours the bin count", () => {
    expect(psi(baseline, shifted, 4)).not.toBe(psi(baseline, shifted, 10));
  });

  it("falls back to equal-width bins when a constant baseline cannot split the range", () => {
    expect(psi([5, 5, 5], [1, 1, 1])).toBeGreaterThan(0.25);
  });
});

describe("ksStatistic", () => {
  it("is 0 for identical samples", () => {
    expect(ksStatistic(baseline, baseline)).toBe(0);
  });

  it("is 1 for fully separated samples", () => {
    expect(ksStatistic([1, 2, 3], [4, 5, 6])).toBe(1);
  });

  it("is the maximum ECDF gap for overlapping samples", () => {
    expect(ksStatistic([0, 0, 0, 0], [0, 1, 1, 1])).toBeCloseTo(0.75, 12);
  });

  it("returns NaN for empty samples", () => {
    expect(Number.isNaN(ksStatistic([], [1]))).toBe(true);
    expect(Number.isNaN(ksStatistic([1], []))).toBe(true);
  });
});

describe("evaluateFeatureDrift", () => {
  it("reports stable features for identical distributions", () => {
    const reports = evaluateFeatureDrift(
      { amount: baseline },
      { amount: baseline },
      undefined,
      100,
    );
    expect(reports).toHaveLength(1);
    expect(reports[0]?.feature).toBe("amount");
    expect(reports[0]?.status).toBe("stable");
    expect(reports[0]?.expectedCount).toBe(500);
    expect(reports[0]?.actualCount).toBe(500);
  });

  it("reports alert for a shifted feature", () => {
    const reports = evaluateFeatureDrift({ amount: baseline }, { amount: shifted }, undefined, 100);
    expect(reports[0]?.status).toBe("alert");
    expect(reports[0]?.psi).toBeGreaterThan(DEFAULT_DRIFT_THRESHOLDS.alert);
  });

  it("returns insufficient_data below minSamples or for a missing side", () => {
    const reports = evaluateFeatureDrift(
      { amount: baseline.slice(0, 5), onlyBaseline: baseline },
      { amount: baseline.slice(0, 5) },
      undefined,
      30,
    );
    expect(reports.map((report) => report.feature)).toEqual(["amount", "onlyBaseline"]);
    expect(reports[0]?.status).toBe("insufficient_data");
    expect(reports[1]?.status).toBe("insufficient_data");
    expect(reports[1]?.actualCount).toBe(0);
  });

  it("uses KS thresholds when the PSI thresholds are wide", () => {
    const thresholds: DriftThresholds = { watch: 10, alert: 20, ksWatch: 0.01, ksAlert: 0.02 };
    const reports = evaluateFeatureDrift(
      { amount: [0, 0, 0, 0] },
      { amount: [1, 1, 1, 1] },
      thresholds,
      1,
    );
    expect(reports[0]?.status).toBe("alert");
  });

  it("uses custom PSI thresholds", () => {
    const strict: DriftThresholds = { watch: 0, alert: 0 };
    const reports = evaluateFeatureDrift({ amount: baseline }, { amount: baseline }, strict, 1);
    expect(reports[0]?.status).toBe("alert");
  });

  it("is deterministic", () => {
    const first = evaluateFeatureDrift({ amount: baseline }, { amount: shifted });
    const second = evaluateFeatureDrift({ amount: baseline }, { amount: shifted });
    expect(first).toEqual(second);
  });

  it("reports alert for a fully shifted constant feature with PSI-only thresholds", () => {
    const reports = evaluateFeatureDrift(
      { amount: [5, 5, 5] },
      { amount: [1, 1, 1] },
      { watch: 0.1, alert: 0.25 },
      1,
    );
    expect(reports[0]?.psi).toBeGreaterThan(0.25);
    expect(reports[0]?.status).toBe("alert");
  });

  it("rejects NaN, negative or inverted thresholds", () => {
    const invalid: DriftThresholds[] = [
      { watch: Number.NaN, alert: 0.25 },
      { watch: 0.1, alert: Number.POSITIVE_INFINITY },
      { watch: -0.1, alert: 0.25 },
      { watch: 0.3, alert: 0.2 },
      { watch: 0.1, alert: 0.25, ksWatch: Number.NaN },
      { watch: 0.1, alert: 0.25, ksAlert: -0.01 },
      { watch: 0.1, alert: 0.25, ksWatch: 0.2, ksAlert: 0.1 },
    ];
    for (const thresholds of invalid) {
      expect(() =>
        evaluateFeatureDrift({ amount: baseline }, { amount: shifted }, thresholds, 1),
      ).toThrow(RangeError);
    }
  });

  it("accepts the default thresholds and freezes them", () => {
    expect(() =>
      evaluateFeatureDrift({ amount: baseline }, { amount: shifted }, DEFAULT_DRIFT_THRESHOLDS),
    ).not.toThrow();
    expect(Object.isFrozen(DEFAULT_DRIFT_THRESHOLDS)).toBe(true);
    expect(() => Object.assign(DEFAULT_DRIFT_THRESHOLDS, { watch: 0.5 })).toThrow();
  });
});

describe("calibrationDrift", () => {
  const perfect = { predicted: [0.25, 0.25, 0.25, 0.25], actual: [1, 0, 0, 0] };

  it("reports zero ECE for perfectly calibrated bins", () => {
    const result = calibrationDrift(perfect, perfect);
    expect(result.expectedCalibrationError).toBeCloseTo(0, 12);
    expect(result.brier).toBeCloseTo(0.1875, 12);
    expect(result.status).toBe("stable");
  });

  it("reports the Brier score of the current sample", () => {
    const current = { predicted: [0, 1], actual: [0, 0] };
    const result = calibrationDrift(perfect, current);
    expect(result.brier).toBeCloseTo(0.5, 12);
    expect(result.expectedCalibrationError).toBeCloseTo(0.5, 12);
    expect(result.status).toBe("alert");
  });

  it("watches a moderate ECE increase and ignores improvements", () => {
    const mild = { predicted: [0.57, 0.57, 0.57, 0.57], actual: [0.5, 0.5, 0.5, 0.5] };
    expect(calibrationDrift(perfect, mild).status).toBe("watch");
    const degradedBaseline = { predicted: [0.9, 0.9], actual: [0, 0] };
    const better = { predicted: [0.25, 0.25, 0.25, 0.25], actual: [0, 0, 1, 0] };
    expect(calibrationDrift(degradedBaseline, better).status).toBe("stable");
  });

  it("returns insufficient_data for empty or mismatched samples", () => {
    const empty = calibrationDrift({ predicted: [], actual: [] }, perfect);
    expect(empty.status).toBe("insufficient_data");
    expect(Number.isNaN(empty.expectedCalibrationError)).toBe(true);
    expect(Number.isNaN(empty.brier)).toBe(true);
    const mismatched = calibrationDrift(perfect, { predicted: [0.5], actual: [0.5, 0.5] });
    expect(mismatched.status).toBe("insufficient_data");
  });

  it("returns insufficient_data for out-of-range or non-finite values instead of clamping", () => {
    const outOfRangePrediction = calibrationDrift(perfect, {
      predicted: [1.2, 0.2],
      actual: [0, 1],
    });
    expect(outOfRangePrediction.status).toBe("insufficient_data");
    expect(Number.isNaN(outOfRangePrediction.expectedCalibrationError)).toBe(true);
    expect(Number.isNaN(outOfRangePrediction.brier)).toBe(true);
    expect(calibrationDrift(perfect, { predicted: [0.2, 0.2], actual: [0, -0.1] }).status).toBe(
      "insufficient_data",
    );
    expect(calibrationDrift(perfect, { predicted: [Number.NaN, 0.2], actual: [0, 1] }).status).toBe(
      "insufficient_data",
    );
  });
});

describe("shouldPromoteChallenger", () => {
  const config = {
    championVersion: "fraud-v1",
    challengerVersion: "fraud-v2",
    shadowSampleRate: 0.1,
    minShadowSamples: 100,
  };

  it("blocks promotion below the shadow sample minimum", () => {
    const result = shouldPromoteChallenger({
      config,
      shadowSamples: 99,
      championMetric: 0.8,
      challengerMetric: 0.9,
      metric: "pr_auc",
    });
    expect(result.promote).toBe(false);
    expect(result.reason).toContain("insufficient shadow samples");
  });

  it("requires a strict improvement by default", () => {
    const tie = shouldPromoteChallenger({
      config,
      shadowSamples: 100,
      championMetric: 0.8,
      challengerMetric: 0.8,
      metric: "precision",
    });
    expect(tie.promote).toBe(false);
    const better = shouldPromoteChallenger({
      config,
      shadowSamples: 100,
      championMetric: 0.8,
      challengerMetric: 0.8001,
      metric: "precision",
    });
    expect(better.promote).toBe(true);
  });

  it("honours minDelta at the boundary", () => {
    const below = shouldPromoteChallenger({
      config,
      shadowSamples: 100,
      championMetric: 0.75,
      challengerMetric: 0.8125,
      metric: "recall",
      minDelta: 0.125,
    });
    expect(below.promote).toBe(false);
    const at = shouldPromoteChallenger({
      config,
      shadowSamples: 100,
      championMetric: 0.75,
      challengerMetric: 0.875,
      metric: "recall",
      minDelta: 0.125,
    });
    expect(at.promote).toBe(true);
  });

  it("treats every supported metric as higher-is-better", () => {
    for (const metric of ["pr_auc", "precision", "recall"] as const) {
      const result = shouldPromoteChallenger({
        config,
        shadowSamples: 100,
        championMetric: 0.9,
        challengerMetric: 0.8,
        metric,
      });
      expect(result.promote).toBe(false);
    }
  });

  it("rejects an invalid shadow sample rate", () => {
    const result = shouldPromoteChallenger({
      config: { ...config, shadowSampleRate: 0 },
      shadowSamples: 1000,
      championMetric: 0.8,
      challengerMetric: 0.9,
      metric: "pr_auc",
    });
    expect(result.promote).toBe(false);
    expect(result.reason).toContain("shadow sample rate");
  });

  it("promotes at the floating-point minDelta boundary", () => {
    const result = shouldPromoteChallenger({
      config,
      shadowSamples: 100,
      championMetric: 0.2,
      challengerMetric: 0.3,
      metric: "pr_auc",
      minDelta: 0.1,
    });
    expect(result.promote).toBe(true);
    expect(result.reason).toContain("minDelta");
  });

  it("fails closed on invalid config values", () => {
    const base = {
      config,
      shadowSamples: 1000,
      championMetric: 0.8,
      challengerMetric: 0.9,
      metric: "pr_auc" as const,
    };
    const invalidConfigs = [
      { ...config, shadowSampleRate: Number.NaN },
      { ...config, shadowSampleRate: 1.5 },
      { ...config, minShadowSamples: Number.NaN },
      { ...config, minShadowSamples: 0 },
      { ...config, minShadowSamples: 1.5 },
    ];
    for (const invalidConfig of invalidConfigs) {
      const result = shouldPromoteChallenger({ ...base, config: invalidConfig });
      expect(result.promote).toBe(false);
      expect(result.reason).toContain("invalid config");
    }
    for (const minDelta of [Number.NaN, -0.1, Number.POSITIVE_INFINITY]) {
      const result = shouldPromoteChallenger({ ...base, minDelta });
      expect(result.promote).toBe(false);
      expect(result.reason).toContain("invalid config");
    }
  });

  it("fails closed on metrics outside [0, 1]", () => {
    const invalidMetrics: Array<[number, number]> = [
      [Number.NaN, 0.9],
      [0.8, Number.POSITIVE_INFINITY],
      [-0.1, 0.9],
      [0.8, 1.5],
    ];
    for (const [championMetric, challengerMetric] of invalidMetrics) {
      const result = shouldPromoteChallenger({
        config,
        shadowSamples: 100,
        championMetric,
        challengerMetric,
        metric: "precision",
      });
      expect(result.promote).toBe(false);
      expect(result.reason).toContain("invalid config");
    }
  });
});

describe("scoreDistributionDrift", () => {
  it("is stable for identical score samples", () => {
    const report = scoreDistributionDrift(baseline, baseline, undefined, 100);
    expect(report.status).toBe("stable");
    expect(report.psi).toBeCloseTo(0, 12);
    expect(report.ks).toBe(0);
  });

  it("alerts on a shifted score distribution", () => {
    const report = scoreDistributionDrift(baseline, shifted, undefined, 100);
    expect(report.status).toBe("alert");
    expect(report.psi).toBeGreaterThan(DEFAULT_DRIFT_THRESHOLDS.alert);
  });

  it("returns insufficient_data below the minimum sample size", () => {
    expect(scoreDistributionDrift([0.1], [0.1], undefined, 30).status).toBe("insufficient_data");
  });
});

describe("reviewRateDrift", () => {
  const sample = (reviewed: number, total: number) => ({ reviewed, total });

  it("is stable when the rate is unchanged", () => {
    const report = reviewRateDrift(sample(100, 1_000), sample(100, 1_000));
    expect(report.status).toBe("stable");
    expect(report.relativeChange).toBe(0);
  });

  it("watches at +25% and alerts at +50%", () => {
    expect(reviewRateDrift(sample(100, 1_000), sample(110, 1_000)).status).toBe("stable");
    expect(reviewRateDrift(sample(100, 1_000), sample(125, 1_000)).status).toBe("watch");
    expect(reviewRateDrift(sample(100, 1_000), sample(150, 1_000)).status).toBe("alert");
  });

  it("treats a positive rate over a zero baseline as an alert", () => {
    const report = reviewRateDrift(sample(0, 100), sample(5, 100));
    expect(report.relativeChange).toBe(Number.POSITIVE_INFINITY);
    expect(report.status).toBe("alert");
    expect(reviewRateDrift(sample(0, 100), sample(0, 100)).status).toBe("stable");
  });

  it("returns insufficient_data for small windows", () => {
    expect(reviewRateDrift(sample(1, 5), sample(5, 100)).status).toBe("insufficient_data");
  });

  it("rejects invalid samples and thresholds", () => {
    expect(() => reviewRateDrift(sample(5, 4), sample(1, 10))).toThrow(RangeError);
    expect(() =>
      reviewRateDrift(sample(0, 10), sample(0, 10), { watchRelative: 0.5, alertRelative: 0.2 }),
    ).toThrow(RangeError);
  });
});

describe("worstDriftStatus", () => {
  it("ranks real verdicts and ignores missing data when one exists", () => {
    expect(worstDriftStatus([])).toBe("stable");
    expect(worstDriftStatus(["stable", "insufficient_data"])).toBe("stable");
    expect(worstDriftStatus(["watch", "alert", "stable"])).toBe("alert");
    expect(worstDriftStatus(["insufficient_data"])).toBe("insufficient_data");
  });
});

describe("averagePrecision", () => {
  it("computes tie-aware average precision", () => {
    expect(averagePrecision([1, 0, 1], [0.9, 0.8, 0.7])).toBeCloseTo(0.833_333, 5);
    expect(averagePrecision([1, 0, 0], [0.9, 0.8, 0.7])).toBeCloseTo(1, 12);
    expect(averagePrecision([0, 0, 1], [0.9, 0.8, 0.7])).toBeCloseTo(1 / 3, 12);
  });

  it("is independent of the order of tied scores", () => {
    expect(averagePrecision([1, 0], [0.5, 0.5])).toBeCloseTo(0.5, 12);
    expect(averagePrecision([0, 1], [0.5, 0.5])).toBeCloseTo(0.5, 12);
  });

  it("returns 0 with no positive label and rejects malformed input", () => {
    expect(averagePrecision([0, 0], [0.1, 0.2])).toBe(0);
    expect(averagePrecision([], [])).toBe(0);
    expect(() => averagePrecision([1], [])).toThrow(RangeError);
    expect(() => averagePrecision([2], [0.1])).toThrow(RangeError);
    expect(() => averagePrecision([1], [Number.NaN])).toThrow(RangeError);
  });
});

describe("serving policy", () => {
  it("validates registry thresholds and refuses malformed pairs", () => {
    expect(normalizeServingThresholds({ review: 0.2, block: 0.6 })).toEqual({
      review: 0.2,
      block: 0.6,
    });
    expect(normalizeServingThresholds({ review: 0, block: 1 })).toEqual({ review: 0, block: 1 });
    for (const invalid of [
      null,
      {},
      { review: 0.5 },
      { review: 0.6, block: 0.2 },
      { review: -0.1, block: 0.2 },
      { review: 0.1, block: 1.2 },
      { review: Number.NaN, block: 0.2 },
    ]) {
      expect(normalizeServingThresholds(invalid)).toBeNull();
    }
  });

  it("maps served thresholds to a decision band", () => {
    const thresholds = { review: 0.2, block: 0.6 };
    expect(decisionForThresholds(0.1, thresholds)).toBe("approve");
    expect(decisionForThresholds(0.2, thresholds)).toBe("review");
    expect(decisionForThresholds(0.6, thresholds)).toBe("block");
  });

  it("models a ruleset challenger independently of the champion model score", () => {
    const low = challengerPolicyDecision({
      kind: "ruleset",
      modelScore: 0.01,
      ruleDecision: "block",
      thresholds: { review: 0.2, block: 0.6 },
    });
    expect(low).toEqual({ kind: "ruleset", decision: "block", score: severityScore("block") });
    const high = challengerPolicyDecision({
      kind: "ruleset",
      modelScore: 0.99,
      ruleDecision: "approve",
      thresholds: { review: 0.2, block: 0.6 },
    });
    expect(high.decision).toBe("approve");
    expect(high.score).toBe(0);
  });

  it("labels a threshold-policy challenger as sharing the champion score", () => {
    const result = challengerPolicyDecision({
      kind: "threshold_policy",
      modelScore: 0.7,
      ruleDecision: "approve",
      thresholds: { review: 0.2, block: 0.6 },
    });
    expect(result).toEqual({ kind: "threshold_policy", decision: "block", score: 0.7 });
  });

  it("defaults undocumented challengers to the ruleset kind", () => {
    expect(challengerKindOf(null)).toBe("ruleset");
    expect(challengerKindOf({})).toBe("ruleset");
    expect(challengerKindOf({ challengerKind: "threshold_policy" })).toBe("threshold_policy");
    expect(challengerKindOf({ challengerKind: "unknown" })).toBe("ruleset");
  });

  it("derives a stable UUID for replayable writes", () => {
    const id = deterministicUuid(["fraud-shadow", "assessment-1", "model-v2"]);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(deterministicUuid(["fraud-shadow", "assessment-1", "model-v2"])).toBe(id);
    expect(deterministicUuid(["fraud-shadow", "assessment-1", "model-v3"])).not.toBe(id);
  });
});

describe("decision input hash chain", () => {
  function entry(
    id: string,
    decisionAt: Date,
    prevHash: string | null,
    overrides: Partial<DecisionInputEntry> = {},
  ): DecisionInputRecord {
    const base: DecisionInputEntry = {
      id,
      assessmentId: "11111111-1111-4111-8111-111111111111",
      subjectId: "TX-1",
      actorUserId: "user-a",
      decision: "review",
      action: "hold",
      championModelVersion: "fraud-v1",
      challengerModelVersion: "fraud-v2",
      thresholdVersion: "thr_abc",
      ruleSetVersion: "rs_def",
      featureVectorHash: "a".repeat(64),
      aggregateHash: null,
      score: 0.42,
      expectedLossMinor: 1_200,
      expectedFraudLossMinor: 800,
      decisionAt,
      prevHash,
      ...overrides,
    };
    const inputHash = hashDecisionInput(base);
    const entryHash = hashDecisionAuditEntry({ id, inputHash, prevHash, decisionAt });
    return { ...base, inputHash, entryHash };
  }

  function chain(): DecisionInputRecord[] {
    const t0 = new Date("2026-08-15T12:00:00.000Z");
    const first = entry("id-1", t0, null);
    const second = entry("id-2", new Date(t0.getTime() + 60_000), first.entryHash);
    const third = entry("id-3", new Date(t0.getTime() + 120_000), second.entryHash);
    return [first, second, third];
  }

  it("accepts an intact chain regardless of input order", () => {
    const entries = chain();
    expect(verifyDecisionInputChain(entries).valid).toBe(true);
    expect(verifyDecisionInputChain([entries[2]!, entries[0]!, entries[1]!]).valid).toBe(true);
    expect(verifyDecisionInputChain(entries).checked).toBe(3);
  });

  it("detects a tampered decision input", () => {
    const entries = chain();
    entries[1] = { ...entries[1]!, featureVectorHash: "b".repeat(64) };
    const result = verifyDecisionInputChain(entries);
    expect(result.valid).toBe(false);
    expect(result.index).toBe(1);
    expect(result.entryId).toBe("id-2");
    expect(result.violation).toBe("input_hash");
  });

  it("detects a broken link and a tampered entry hash", () => {
    const brokenLink = chain();
    brokenLink[2] = { ...brokenLink[2]!, prevHash: "deadbeef" };
    expect(verifyDecisionInputChain(brokenLink).violation).toBe("prev_hash");

    const tampered = chain();
    tampered[0] = { ...tampered[0]!, entryHash: "0".repeat(64) };
    const result = verifyDecisionInputChain(tampered);
    expect(result.valid).toBe(false);
    expect(result.violation).toBe("entry_hash");
  });

  it("orders same-instant entries by id", () => {
    const at = new Date("2026-08-15T12:00:00.000Z");
    const a = entry("id-a", at, null);
    const b = entry("id-b", at, a.entryHash);
    expect(verifyDecisionInputChain([b, a]).valid).toBe(true);
  });

  it("accepts a mid-chain slice (per-assessment history)", () => {
    expect(verifyDecisionInputChain(chain().slice(1)).valid).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// DB-gated integration (self-skips without a local database, same pattern as
// risk.test.ts). Run for real with:
//   bun --env-file=.env.local --conditions=react-server test \
//     packages/services/tests/drift-monitoring.test.ts
// ---------------------------------------------------------------------------

type DbModule = typeof import("@repo/database");

let dbModule: DbModule | null = null;
const runId = `drift-test-${Date.now()}`;
const createdUserIds: string[] = [];

async function makeUser(label: string, role: string): Promise<string> {
  const id = `${runId}-${label}`;
  createdUserIds.push(id);
  await dbModule!.db.insert(dbModule!.users).values({
    id,
    name: label,
    email: `${id}@trustpay.test`,
    emailVerified: true,
    role,
  });
  return id;
}

/** Runs `work`, expects the append-only trigger to reject it, returns the message. */
async function appendOnlyRejection(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    const cause = (error as { cause?: unknown }).cause;
    return `${(error as Error).message} ${cause instanceof Error ? cause.message : String(cause ?? "")}`;
  }
  throw new Error("expected the append-only trigger to reject the transaction");
}

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
  } catch {
    dbModule = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const { sql } = await import("drizzle-orm");
  const db = dbModule.db;
  // Alerts cascade with their snapshot. Queue rows precede assessments.
  await db
    .delete(dbModule.fraudDriftSnapshots)
    .where(sql`${dbModule.fraudDriftSnapshots.modelVersion} = ${runId}`);
  const queueRows = await db
    .select({ id: dbModule.analystQueue.id })
    .from(dbModule.analystQueue)
    .where(sql`${dbModule.analystQueue.txnId} like ${`${runId}%`}`);
  if (queueRows.length > 0) {
    const { inArray } = await import("drizzle-orm");
    await db.delete(dbModule.analystDecisions).where(
      inArray(
        dbModule.analystDecisions.queueId,
        queueRows.map((row) => row.id),
      ),
    );
  }
  await db
    .delete(dbModule.analystQueue)
    .where(sql`${dbModule.analystQueue.txnId} like ${`${runId}%`}`);
  await db
    .delete(dbModule.fraudShadowDecisions)
    .where(sql`${dbModule.fraudShadowDecisions.championModelVersion} like ${`${runId}%`}`);
  await db
    .delete(dbModule.fraudAssessments)
    .where(sql`${dbModule.fraudAssessments.subjectId} like ${`${runId}%`}`);
  await db
    .delete(dbModule.riskThresholdVersions)
    .where(sql`${dbModule.riskThresholdVersions.modelName} like ${`${runId}%`}`);
  await db
    .delete(dbModule.fraudModelRegistry)
    .where(sql`${dbModule.fraudModelRegistry.modelName} like ${`${runId}%`}`);
  if (createdUserIds.length > 0) {
    await db.delete(dbModule.users).where(
      sql`${dbModule.users.id} in (${sql.join(
        createdUserIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  }
});

describe("drift monitoring job (local dev database)", () => {
  it("captures a real snapshot from assessments, dispatches and acknowledges alerts", async () => {
    if (!dbModule) return;
    const { createFraudMonitoringService } = await import("../src/risk/monitoring/drift-service");
    const db = dbModule.db;
    const admin = { userId: await makeUser("drift-admin", "admin"), role: "admin" as const };
    const now = new Date();
    const baselineAt = new Date(now.getTime() - 2 * 3_600_000);
    const currentAt = new Date(now.getTime() - 30 * 60_000);
    const rows = Array.from({ length: 80 }, (_, index) => {
      const isCurrent = index >= 40;
      const score = isCurrent ? 0.7 + (index % 10) / 100 : 0.05 + (index % 10) / 1_000;
      return {
        subjectType: "qr_payment",
        subjectId: `${runId}-${index}`,
        amountMinor: isCurrent ? 120_000 + index : 5_000 + index,
        currency: "DZD",
        decision: isCurrent ? (index % 3 === 0 ? "block" : "review") : "approve",
        modelDecision: isCurrent ? "review" : "approve",
        ruleDecision: "allow",
        score,
        reviewThreshold: 0.16305,
        blockThreshold: 0.247937,
        reasonCodes: [],
        explanations: [],
        modelName: "test-model",
        modelVersion: "test-v1",
        features: {
          amount: isCurrent ? 120_000 + index : 5_000 + index,
          velocity: isCurrent ? 9 : 1,
        },
        calibratedScore: score,
        productionProbability: score,
        createdAt: isCurrent ? currentAt : baselineAt,
        eventTime: isCurrent ? currentAt : baselineAt,
        decisionAt: isCurrent ? currentAt : baselineAt,
      };
    });
    const inserted = await db
      .insert(dbModule.fraudAssessments)
      .values(rows)
      .returning({ id: dbModule.fraudAssessments.id });
    await db.insert(dbModule.analystQueue).values(
      inserted.slice(40, 60).map((row, index) => ({
        assessmentId: row.id,
        txnId: `${runId}-txn-${index}`,
        decision: index % 2 === 0 ? "block" : "review",
        status: "decided",
        disposition: index % 2 === 0 ? "confirmed_fraud" : "legitimate",
        dispositionSource: "simulated",
        finalLabel: index % 2 === 0 ? 1 : 0,
        decidedAt: currentAt,
      })),
    );

    const dispatched: { title: string; body: string }[] = [];
    const monitoring = createFraudMonitoringService({
      database: db,
      now: () => now,
      minSamples: 10,
      notifier: {
        async notify({ alerts }) {
          dispatched.push({ title: `${alerts.length} alerts`, body: alerts[0]!.message });
          return { delivered: 1, failed: 0, errors: [] };
        },
      },
    });
    const result = await monitoring.captureDriftSnapshot(admin, { windowMinutes: 1_440 });
    // Other suites may have scored payments in the same window; this run adds 80.
    expect(result.snapshot.assessmentCount).toBeGreaterThanOrEqual(80);
    expect(result.snapshot.featureReports.map((report) => report.feature)).toEqual(
      expect.arrayContaining(["amount", "amountMinor", "score", "velocity"]),
    );
    expect(result.snapshot.status).not.toBe("insufficient_data");
    expect(result.snapshot.scorePsi).toBeGreaterThan(0.25);
    expect(result.alerts.length).toBeGreaterThan(0);
    // The alert is dispatched out, not only persisted.
    expect(dispatched).toHaveLength(1);
    expect(result.notification).toEqual({ delivered: 1, failed: 0, errors: [] });

    const listed = await monitoring.listSnapshots(admin, { limit: 5 });
    expect(listed.some((snapshot) => snapshot.id === result.snapshot.id)).toBe(true);
    const open = await monitoring.listAlerts(admin, { limit: 10 });
    expect(open.length).toBeGreaterThan(0);
    const acknowledged = await monitoring.acknowledgeAlert(admin, open[0]!.id);
    expect(acknowledged.acknowledgedAt).not.toBeNull();
    const overview = await monitoring.getOverview(admin);
    expect(overview.latest?.id).toBe(result.snapshot.id);

    // The operational chain-verification path (API action -> service method).
    // The decision-input chain is trigger-protected and must verify; the
    // analyst chain is reported structurally because legacy test cleanup has
    // deleted rows from it in this shared dev database.
    const { createFraudService } = await import("../src/risk/fraud-service");
    const chainPayerId = await makeUser("drift-chain-payer");
    const fraud = createFraudService({ database: db });
    await fraud.scorePayment(
      { userId: chainPayerId, role: "user" },
      { amountDzd: 2_500, channel: "mobile", subjectId: `${runId}-chain-proof` },
    );
    const chains = await fraud.verifyAuditChains(admin);
    expect(chains.decisionInputs.valid).toBe(true);
    expect(chains.decisionInputs.checked).toBeGreaterThan(0);
    expect(typeof chains.analyst.valid).toBe("boolean");
    expect(chains.truncated).toBe(false);
  });

  it("pages the chain verification and reports the cap honestly", async () => {
    if (!dbModule) return;
    const { createFraudService } = await import("../src/risk/fraud-service");
    const fraud = createFraudService({ database: dbModule.db });
    const adminId = await makeUser("chain-admin", "admin");
    const payerId = await makeUser("chain-payer");
    const admin = { userId: adminId, role: "admin" as const };
    for (let index = 0; index < 3; index += 1) {
      await fraud.scorePayment(
        { userId: payerId, role: "user" },
        { amountDzd: 2_500, channel: "mobile", subjectId: `${runId}-paged-${index}` },
      );
    }
    const capped = await fraud.verifyAuditChains(admin, { maxEntries: 2, batchSize: 1 });
    expect(capped.decisionInputs.valid).toBe(true);
    expect(capped.chainLength.decisionInputs).toBeLessThanOrEqual(2);
    expect(capped.truncated).toBe(true);
    const full = await fraud.verifyAuditChains(admin, { maxEntries: 1_000_000, batchSize: 2 });
    expect(full.decisionInputs.valid).toBe(true);
    expect(full.truncated).toBe(false);
    expect(full.chainLength.decisionInputs).toBeGreaterThanOrEqual(3);
  });
});

describe("model registry (local dev database)", () => {
  it("registers, shadows, gates, activates and rolls back versions", async () => {
    if (!dbModule) return;
    const { createFraudModelRegistryService } =
      await import("../src/risk/monitoring/model-registry");
    const db = dbModule.db;
    const registry = createFraudModelRegistryService({ database: db, now: () => new Date() });
    const adminId = await makeUser("admin", "admin");
    const supervisorId = await makeUser("super", "superAdmin");
    const admin = { userId: adminId, role: "admin" as const };
    const supervisor = { userId: supervisorId, role: "superAdmin" as const };
    const modelName = `${runId}-model`;
    const first = await registry.registerModel(admin, {
      modelName,
      modelVersion: `${runId}-v1`,
      artifactHash: `${runId}-artifact-1`,
      thresholds: { review: 0.16, block: 0.25 },
    });
    const second = await registry.registerModel(admin, {
      modelName,
      modelVersion: `${runId}-v2`,
      artifactHash: `${runId}-artifact-2`,
      thresholds: { review: 0.2, block: 0.3 },
    });

    expect((await registry.activateModel(admin, { modelId: first.id })).status).toBe("champion");
    expect(
      (await registry.startShadow(admin, { modelId: second.id, sampleRate: 0.5 })).status,
    ).toBe("challenger");
    // No matured shadow samples yet: the gate refuses.
    await expect(registry.activateModel(admin, { modelId: second.id })).rejects.toThrow(
      /promotion gate/,
    );
    // Forcing is a supervisor-only override.
    await expect(
      registry.activateModel(admin, { modelId: second.id, force: true }),
    ).rejects.toThrow();
    expect(
      (await registry.activateModel(supervisor, { modelId: second.id, force: true })).status,
    ).toBe("champion");
    const rolledBack = await registry.rollbackModel(admin);
    expect(rolledBack.id).toBe(first.id);
    expect(rolledBack.status).toBe("champion");

    const { sql } = await import("drizzle-orm");
    const versions = await db
      .select()
      .from(dbModule.riskThresholdVersions)
      .where(sql`${dbModule.riskThresholdVersions.modelName} = ${modelName}`);
    expect(versions.length).toBeGreaterThanOrEqual(2);
  });

  it("evaluates pr_auc from shadow scores instead of mapping it to precision", async () => {
    if (!dbModule) return;
    const { createFraudModelRegistryService } =
      await import("../src/risk/monitoring/model-registry");
    const { averagePrecision } = await import("../src/risk/monitoring/drift");
    const db = dbModule.db;
    const registry = createFraudModelRegistryService({ database: db });
    const adminId = await makeUser("promo-admin", "admin");
    const admin = { userId: adminId, role: "admin" as const };
    const modelName = `${runId}-promo`;
    const champion = await registry.registerModel(admin, {
      modelName,
      modelVersion: `${runId}-promo-v1`,
      artifactHash: `${runId}-promo-a1`,
      thresholds: { review: 0.2, block: 0.6 },
    });
    await registry.activateModel(admin, { modelId: champion.id });
    const challenger = await registry.registerModel(admin, {
      modelName,
      modelVersion: `${runId}-promo-v2`,
      artifactHash: `${runId}-promo-a2`,
      thresholds: { review: 0.2, block: 0.6 },
    });
    await registry.startShadow(admin, { modelId: challenger.id, sampleRate: 1 });

    const labels = [1, 0, 1, 1, 0, 0, 1, 0];
    const championScores = [0.9, 0.85, 0.7, 0.6, 0.55, 0.4, 0.3, 0.2];
    const challengerScores = [0.2, 0.9, 0.2, 0.9, 0.2, 0.9, 0.2, 0.9];
    for (let index = 0; index < labels.length; index += 1) {
      const [assessment] = await db
        .insert(dbModule.fraudAssessments)
        .values({
          subjectType: "qr_payment",
          subjectId: `${runId}-promo-${index}`,
          amountMinor: 1_000,
          currency: "DZD",
          decision: "review",
          modelDecision: "review",
          ruleDecision: "approve",
          score: championScores[index]!,
          reviewThreshold: 0.2,
          blockThreshold: 0.6,
          modelName: "test",
          modelVersion: "test",
        })
        .returning({ id: dbModule.fraudAssessments.id });
      const label = labels[index]!;
      await db.insert(dbModule.analystQueue).values({
        assessmentId: assessment!.id,
        txnId: `${runId}-promo-${index}`,
        decision: "review",
        status: "decided",
        disposition: label === 1 ? "confirmed_fraud" : "legitimate",
        dispositionSource: "simulated",
        finalLabel: label,
        decidedAt: new Date(),
      });
      await db.insert(dbModule.fraudShadowDecisions).values({
        assessmentId: assessment!.id,
        championModelVersion: champion.modelVersion,
        challengerModelVersion: challenger.modelVersion,
        championThresholds: { review: 0.2, block: 0.6 },
        challengerThresholds: { review: 0.2, block: 0.6 },
        championDecision: championScores[index]! >= 0.2 ? "review" : "approve",
        challengerDecision: challengerScores[index]! >= 0.2 ? "review" : "approve",
        championScore: championScores[index]!,
        challengerScore: challengerScores[index]!,
        featuresHash: `${runId}-promo-${index}`,
      });
    }
    const report = await registry.promotionReport(admin, {
      challengerId: challenger.id,
      metric: "pr_auc",
    });
    expect(report.metric).toBe("pr_auc");
    expect(report.shadowSamples).toBe(labels.length);
    expect(report.championMetric).toBeCloseTo(averagePrecision(labels, championScores), 10);
    expect(report.challengerMetric).toBeCloseTo(averagePrecision(labels, challengerScores), 10);
    // The old mapping silently returned precision; PR AUC is a different number.
    const championFlags = championScores.filter((score) => score >= 0.2).length;
    const championPrecision =
      labels.filter((label, index) => label === 1 && championScores[index]! >= 0.2).length /
      championFlags;
    expect(report.championMetric).not.toBeCloseTo(championPrecision, 6);
  });

  it("serves the champion registry thresholds and follows rollback", async () => {
    if (!dbModule) return;
    const { createFraudService } = await import("../src/risk/fraud-service");
    const { createFraudModelRegistryService } =
      await import("../src/risk/monitoring/model-registry");
    const { FRAUD_MODEL_BUNDLE } = await import("../src/risk/fraud/model");
    const db = dbModule.db;
    const fraud = createFraudService({ database: db });
    const registry = createFraudModelRegistryService({ database: db });
    const adminId = await makeUser("serving-admin", "superAdmin");
    const payerId = await makeUser("serving-payer");
    const admin = { userId: adminId, role: "superAdmin" as const };
    const modelName = FRAUD_MODEL_BUNDLE.metadata.name;
    const existing = await registry.getChampion(modelName);
    const warm = await registry.registerModel(admin, {
      modelName,
      modelVersion: `${runId}-serving-warm`,
      artifactHash: `${runId}-serving-warm-artifact`,
      thresholds: { review: 0.4, block: 0.8 },
    });
    const tight = await registry.registerModel(admin, {
      modelName,
      modelVersion: `${runId}-serving-tight`,
      artifactHash: `${runId}-serving-tight-artifact`,
      thresholds: { review: 0.000001, block: 0.999999 },
    });
    await registry.activateModel(admin, {
      modelId: warm.id,
      ...(existing ? { force: true } : {}),
    });
    await registry.activateModel(admin, { modelId: tight.id, force: true });
    try {
      const scored = await fraud.scorePayment(
        { userId: payerId, role: "user" },
        {
          amountDzd: 2_500,
          currency: "USD",
          channel: "mobile",
          subjectId: `${runId}-serving-tight`,
        },
      );
      expect(scored.decision).not.toBe("approve");
      const record = await fraud.getAssessment(admin, scored.assessmentId);
      const snapshot = record.policySnapshot as {
        championPolicySource: string;
        thresholds: { review: number; block: number };
        championModelVersion: string;
      };
      expect(snapshot.championPolicySource).toBe("registry");
      expect(snapshot.thresholds).toEqual({ review: 0.000001, block: 0.999999 });
      expect(snapshot.championModelVersion).toBe(`${runId}-serving-tight`);

      // Rollback moves the served policy back to the warm champion.
      const rolledBack = await registry.rollbackModel(admin, { toModelId: warm.id });
      expect(rolledBack.id).toBe(warm.id);
      const relaxed = await fraud.scorePayment(
        { userId: payerId, role: "user" },
        {
          amountDzd: 2_500,
          currency: "USD",
          channel: "mobile",
          subjectId: `${runId}-serving-warm`,
        },
      );
      expect(relaxed.decision).toBe("approve");
      const relaxedRecord = await fraud.getAssessment(admin, relaxed.assessmentId);
      expect(
        (relaxedRecord.policySnapshot as { thresholds: { review: number } }).thresholds.review,
      ).toBe(0.4);

      // A failing shadow write must not fail the payment: the shadow insert
      // happens after the transaction and is best effort.
      await registry.startShadow(admin, { modelId: tight.id, sampleRate: 1 });
      const proxy = new Proxy(db, {
        get(target, property, receiver) {
          if (property === "insert") {
            return (table: unknown) => {
              if (table === dbModule!.fraudShadowDecisions) {
                return {
                  values: () => ({
                    onConflictDoNothing: async () => {
                      throw new Error("shadow write exploded");
                    },
                  }),
                };
              }
              return target.insert(table as never);
            };
          }
          return Reflect.get(target, property, receiver) as unknown;
        },
      }) as typeof db;
      const resilient = createFraudService({ database: proxy });
      const survived = await resilient.scorePayment(
        { userId: payerId, role: "user" },
        {
          amountDzd: 2_500,
          currency: "USD",
          channel: "mobile",
          subjectId: `${runId}-serving-shadow-fail`,
        },
      );
      expect(survived.assessmentId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
    } finally {
      const { eq } = await import("drizzle-orm");
      await db
        .delete(dbModule.riskThresholdVersions)
        .where(eq(dbModule.riskThresholdVersions.modelVersion, `${runId}-serving-tight`));
      await db
        .delete(dbModule.riskThresholdVersions)
        .where(eq(dbModule.riskThresholdVersions.modelVersion, `${runId}-serving-warm`));
      await db
        .delete(dbModule.fraudModelRegistry)
        .where(eq(dbModule.fraudModelRegistry.id, tight.id));
      await db
        .delete(dbModule.fraudModelRegistry)
        .where(eq(dbModule.fraudModelRegistry.id, warm.id));
      if (existing) {
        await db
          .update(dbModule.fraudModelRegistry)
          .set({ status: "champion" })
          .where(eq(dbModule.fraudModelRegistry.id, existing.id));
      }
    }
  });
});

describe("append-only enforcement (local dev database)", () => {
  it("rejects mutations of the decision-input chain and analyst chain", async () => {
    if (!dbModule) return;
    const { eq } = await import("drizzle-orm");
    const db = dbModule.db;
    const [assessment] = await db
      .insert(dbModule.fraudAssessments)
      .values({
        subjectType: "qr_payment",
        subjectId: `${runId}-trigger`,
        amountMinor: 1_000,
        currency: "DZD",
        decision: "review",
        modelDecision: "review",
        ruleDecision: "allow",
        score: 0.3,
        reviewThreshold: 0.16,
        blockThreshold: 0.25,
        reasonCodes: [],
        explanations: [],
        modelName: "test-model",
        modelVersion: "test-v1",
        features: {},
      })
      .returning({ id: dbModule.fraudAssessments.id });
    const [queue] = await db
      .insert(dbModule.analystQueue)
      .values({
        assessmentId: assessment!.id,
        txnId: `${runId}-trigger`,
        decision: "review",
        status: "pending",
      })
      .returning({ id: dbModule.analystQueue.id });

    // Rolled-back transactions prove the trigger without leaving audit rows.
    const analystMessage = await appendOnlyRejection(
      db.transaction(async (tx) => {
        await tx.insert(dbModule!.analystDecisions).values({
          queueId: queue!.id,
          txnId: `${runId}-trigger`,
          actorType: "analyst",
          actorId: "tester",
          action: "claim",
        });
        await tx.update(dbModule!.analystDecisions).set({ action: "override" });
      }),
    );
    expect(analystMessage).toContain("append-only");

    const inputMessage = await appendOnlyRejection(
      db.transaction(async (tx) => {
        await tx.insert(dbModule!.fraudDecisionAudit).values({
          assessmentId: assessment!.id,
          decision: "review",
          championModelVersion: "v1",
          thresholdVersion: "thr",
          ruleSetVersion: "rs",
          featureVectorHash: "f",
          score: 0.3,
          decisionAt: new Date(),
          inputHash: "i",
          entryHash: "e",
        });
        await tx.delete(dbModule!.fraudDecisionAudit);
      }),
    );
    expect(inputMessage).toContain("append-only");

    await db.delete(dbModule.analystQueue).where(eq(dbModule.analystQueue.id, queue!.id));
    await db
      .delete(dbModule.fraudAssessments)
      .where(eq(dbModule.fraudAssessments.id, assessment!.id));
  });
});
